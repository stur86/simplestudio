// Browser checks of the Web Audio engine: `bun scripts/check-sound.ts`.
// Runs the checks of check-sound.page.ts in headless Chromium, prints one line
// for each, and exits with code 1 if one fails.

import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { chromium, type Browser, type Page } from "playwright-core";
import type { CheckResult } from "./check-sound.page.ts";

/** Pages that work at the same time, each in its own process. */
const PAGE_COUNT = 6;
/** Longest time for one check, in milliseconds. */
const CHECK_TIMEOUT = 20_000;

/** Find the browser: CHROMIUM_PATH, else the newest one that Playwright installed. */
function findChromium(): string {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  const root = join(homedir(), ".cache/ms-playwright");
  const revision = (folder: string) => Number(folder.slice("chromium-".length));
  const path = (existsSync(root) ? readdirSync(root) : [])
    .filter((folder) => /^chromium-\d+$/.test(folder))
    .sort((a, b) => revision(b) - revision(a))
    .map((folder) => join(root, folder, "chrome-linux64/chrome"))
    .find((file) => existsSync(file));
  if (!path) throw new Error(`No Chromium in ${root}. Set CHROMIUM_PATH.`);
  return path;
}

/** Bundle the page part into one script. */
async function bundlePage(): Promise<string> {
  const build = await Bun.build({
    entrypoints: [join(import.meta.dir, "check-sound.page.ts")],
    target: "browser",
    format: "iife",
  });
  if (!build.success) throw new AggregateError(build.logs, "The page part does not build.");
  return build.outputs[0]!.text();
}

/** Open a page of its own process with the checks loaded. */
async function openPage(browser: Browser, script: string, errors: string[]): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addScriptTag({ content: script });
  return page;
}

/** Run one check. A check that hangs or breaks the page is a failure, not a crash. */
async function runCheck(page: Page, index: number): Promise<CheckResult> {
  let timer: Timer | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("timeout")), CHECK_TIMEOUT);
  });
  try {
    return await Promise.race([page.evaluate((i) => window.soundChecks.run(i), index), timeout]);
  } catch (error) {
    return { ok: false, detail: String(error) };
  } finally {
    clearTimeout(timer);
  }
}

const started = performance.now();
const script = await bundlePage();
const browser = await chromium.launch({
  executablePath: findChromium(),
  args: ["--autoplay-policy=no-user-gesture-required", "--mute-audio"],
});
const pageErrors: string[] = [];
const results: CheckResult[] = [];
let names: string[] = [];
try {
  const firstPage = await openPage(browser, script, pageErrors);
  names = await firstPage.evaluate(() => window.soundChecks.names);
  let next = 0;
  const work = async (page: Page) => {
    while (next < names.length) {
      const index = next++;
      const result = await runCheck(page, index);
      results[index] = result;
      // The page can be stuck or damaged after a failure, so use a new one.
      if (!result.ok && next < names.length) {
        void page.context().close().catch(() => {});
        page = await openPage(browser, script, pageErrors);
      }
    }
  };
  const others = Array.from({ length: PAGE_COUNT - 1 }, async () =>
    work(await openPage(browser, script, pageErrors)),
  );
  await Promise.all([work(firstPage), ...others]);
} finally {
  await browser.close();
}

// Errors outside a check, for example in an event handler of the engine.
if (pageErrors.length > 0) {
  names.push("uncaught errors in the page");
  results.push({ ok: false, detail: [...new Set(pageErrors)].join("; ") });
}

names.forEach((name, i) => {
  const { ok, detail } = results[i]!;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}: ${detail}`);
});
const failed = results.filter(({ ok }) => !ok).length;
const seconds = ((performance.now() - started) / 1000).toFixed(1);
console.log(`\n${results.length - failed} passed, ${failed} failed, ${seconds} s`);
process.exit(failed > 0 ? 1 : 0);
