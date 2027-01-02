// Tests of the server part for agents, with real requests of an MCP client and a page that
// answers with fixed values.
import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import type { PageMessage, ToolCall } from "../../src/agent/protocol.ts";
import type { RunTool } from "../../src/agent/runTool.ts";
import { version } from "../../package.json";
import { TOOLS } from "../../src/agent/tools.ts";
import { encodeWav, measureWav } from "../../src/player/wav.ts";
import { createBridge } from "../../src/server/bridge.ts";
import { saveExport } from "../../src/server/exports.ts";
import { isLocalRequest } from "../../src/server/localOnly.ts";
import { hidePage } from "../page.ts";

// A server has no page, so the network functions must be the real ones here. The MCP library
// takes them when it loads; thus it can load only after the DOM has gone.
const showPage = hidePage();
const { Client: McpClient } = await import("@modelcontextprotocol/sdk/client/index.js");
const { StreamableHTTPClientTransport } = await import(
  "@modelcontextprotocol/sdk/client/streamableHttp.js"
);
const { createAgentRoutes } = await import("../../src/server/agentRoutes.ts");

let folder: string;
let server: ReturnType<typeof serve>;
let pages: WebSocket[] = [];

function serve() {
  const { routes, websocket } = createAgentRoutes({ bridge: createBridge(), exportsFolder: folder });
  return Bun.serve({ port: 0, routes, websocket });
}

const urlOf = (path: string) => `http://localhost:${server.port}${path}`;

/** Connect a page that answers each call. */
async function openPage(answer: (call: ToolCall, page: WebSocket) => PageMessage): Promise<WebSocket> {
  const page = new WebSocket(`ws://localhost:${server.port}/agent-link`);
  pages.push(page);
  page.addEventListener("message", ({ data }) => {
    page.send(JSON.stringify(answer(JSON.parse(String(data)), page)));
  });
  await new Promise((resolve) => page.addEventListener("open", resolve));
  return page;
}

/** A page that gives its name. */
const named = (name: string) => ({ id }: ToolCall): PageMessage => ({
  type: "result",
  id,
  value: { name },
  audioCount: 0,
});

/** Connect a client, use it, and close it. */
async function withClient<T>(use: (client: Client) => Promise<T>): Promise<T> {
  const client = new McpClient({ name: "test", version: "1" });
  await client.connect(new StreamableHTTPClientTransport(new URL(urlOf("/mcp"))));
  try {
    return await use(client);
  } finally {
    await client.close();
  }
}

const call = (name: string, args: Record<string, unknown> = {}): Promise<any> =>
  withClient((client) => client.callTool({ name, arguments: args }));

beforeAll(async () => {
  folder = await mkdtemp(join(import.meta.dir, "../../.exports-test-"));
  server = serve();
});

afterEach(async () => {
  for (const page of pages) page.close();
  pages = [];
  await Bun.sleep(20);
});

afterAll(async () => {
  await server.stop(true);
  await rm(folder, { recursive: true });
  showPage();
});

describe("the MCP endpoint", () => {
  test("desktop access can be started and stopped without stopping the web server", async () => {
    let enabled = false;
    const { routes, websocket } = createAgentRoutes({
      bridge: createBridge(), exportsFolder: folder, desktop: true, isEnabled: () => enabled,
    });
    const desktop = Bun.serve({ hostname: "127.0.0.1", port: 0, routes, websocket });
    const status = async (path: string) => (await fetch(new URL(path, desktop.url))).status;
    try {
      expect(await status("/mcp")).toBe(403);
      expect(await status("/agent-link")).toBe(403);
      enabled = true;
      expect(await status("/mcp")).toBe(405); // MCP requires POST.
      expect(await status("/agent-link")).toBe(426); // Only a WebSocket can connect.
      enabled = false;
      expect(await status("/mcp")).toBe(403);
      expect(await status("/agent-link")).toBe(403);
    } finally {
      await desktop.stop(true);
    }
  });

  test("lists all tools with their arguments, and tells how to start", async () => {
    await withClient(async (client) => {
      const { tools } = await client.listTools();
      expect(tools.map(({ name }) => name).sort()).toEqual(Object.keys(TOOLS).sort());
      const addNotes = tools.find(({ name }) => name === "add_notes")!;
      expect(addNotes.inputSchema.required).toEqual(["track", "notes"]);
      expect(tools.find(({ name }) => name === "get_song")!.annotations!.readOnlyHint).toBe(true);
      const destructive = tools.filter(({ annotations }) => annotations!.destructiveHint);
      expect(destructive.map(({ name }) => name)).toEqual(["delete_song"]);
      expect(client.getInstructions()).toContain("get_song");
      expect(client.getServerVersion()!.version).toBe(version);
    });
  });

  test("tells the agent if no page is open", async () => {
    const result = await call("get_song");
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("not open");
  });

  test("gives a call to the page and its answer to the agent", async () => {
    let received: ToolCall | undefined;
    await openPage((toolCall) => {
      received = toolCall;
      return named("one")(toolCall);
    });
    const result = await call("get_notes", { track: "a", from_bar: 2 });
    expect(received).toMatchObject({ tool: "get_notes", args: { track: "a", from_bar: 2 } });
    expect(result.content).toEqual([{ type: "text", text: '{"name":"one"}' }]);
  });

  test("gives errors of the page, and refuses incorrect arguments before the page", async () => {
    let count = 0;
    await openPage(({ id }) => {
      count += 1;
      return { type: "error", id, message: "No such track." };
    });
    expect(await call("get_notes", { track: "a" })).toMatchObject({
      isError: true,
      content: [{ text: "No such track." }],
    });
    const refused = await call("get_notes", { track: "a", bar: 2 }).catch(() => ({ isError: true }));
    expect(refused.isError).toBe(true);
    expect(count).toBe(1);
  });

  test("uses the page that the user used last", async () => {
    const first = await openPage(named("first"));
    await openPage(named("second"));
    expect((await call("get_song")).content[0].text).toContain("second");
    first.send(JSON.stringify({ type: "active" }));
    await Bun.sleep(20);
    expect((await call("get_song")).content[0].text).toContain("first");
    first.close();
    await Bun.sleep(20);
    expect((await call("get_song")).content[0].text).toContain("second");
  });

  test("ends a call when its page goes away", async () => {
    await openPage((toolCall, page) => {
      page.close();
      return named("gone")(toolCall);
    });
    const result = await call("get_song");
    expect(result.isError).toBe(true);
  });

  test("writes exported audio to a file, and gives the sound only on request", async () => {
    const samples = new Float32Array(4410).fill(0.5);
    await openPage(({ id }, page) => {
      page.send(encodeWav({ samples, sampleRate: 44100 }));
      return { type: "result", id, value: { title: "My / song" }, audioCount: 1 };
    });
    const plain = await call("export_audio");
    expect(plain.content).toHaveLength(1);
    const facts = JSON.parse(plain.content[0].text);
    expect(facts).toMatchObject({ seconds: 0.1, peak: 0.5, mean_level_db: -6 });
    expect(facts.file).toStartWith(folder);
    expect(await Bun.file(facts.file).slice(0, 4).text()).toBe("RIFF");
    const [, audio] = (await call("export_audio", { include_audio: true })).content;
    expect(audio).toMatchObject({ type: "audio", mimeType: "audio/wav" });
    expect(Buffer.from(audio.data, "base64").byteLength).toBe(44 + 8820);
  });
});

describe("access", () => {
  const post = (headers: Record<string, string>) =>
    fetch(urlOf("/mcp"), { method: "POST", headers, body: "{}" }).then(({ status }) => status);

  test("other sites get no access", async () => {
    expect(await post({ origin: "https://example.com" })).toBe(403);
    expect(await post({ origin: "null" })).toBe(403);
    expect(await post({ host: `example.com:${server.port}` })).toBe(403);
    const link = await fetch(urlOf("/agent-link"), { headers: { origin: "https://example.com" } });
    expect(link.status).toBe(403);
    expect((await fetch(urlOf("/mcp"))).status).toBe(405);
  });

  test("other computers get no access", () => {
    const request = new Request("http://localhost/mcp", { headers: { host: "localhost:3000" } });
    expect(isLocalRequest(request, "127.0.0.1")).toBe(true);
    expect(isLocalRequest(request, "::1")).toBe(true);
    expect(isLocalRequest(request, "::ffff:127.0.0.1")).toBe(true);
    expect(isLocalRequest(request, "192.168.1.5")).toBe(false);
    expect(isLocalRequest(request, undefined)).toBe(false);
  });
});

test("a call without an answer ends", async () => {
  const bridge = createBridge({ callTime: 10 });
  bridge.connect({ send: () => {} });
  expect(bridge.call("get_song", {})).rejects.toThrow("no answer");
});

test("only the newest 20 exports stay, and other files are not touched", async () => {
  const own = await mkdtemp(join(folder, "many-"));
  await Bun.write(join(own, "mine.wav"), "x");
  const wav = new Uint8Array(encodeWav({ samples: new Float32Array(2).fill(1), sampleRate: 44100 }));
  for (let day = 1; day <= 22; day++) {
    await saveExport(own, "s", "wav", wav, new Date(2026, 0, day));
    if (day === 1) await saveExport(own, "s", "json", "{}", new Date(2026, 0, day));
  }
  const names = (await readdir(own)).sort();
  expect(names).toHaveLength(22);
  // The sound files do not remove the older song file.
  expect(names.filter((name) => name.endsWith(".json"))).toHaveLength(1);
  expect(names).toContain("mine.wav");
  expect(names[0]).toStartWith("202601");
  expect(measureWav(wav)).toMatchObject({ peak: 1, meanDb: 0 });
});

describe("the link of a real page", () => {
  /** Load the page part with the few things that it needs from a browser. */
  async function linkPage(run: RunTool, hostname = "localhost"): Promise<() => void> {
    Object.assign(globalThis, {
      location: { hostname, href: urlOf("/studio.html") },
      document: { hasFocus: () => true },
      addEventListener: () => {},
      removeEventListener: () => {},
    });
    const { startPageLink } = await import("../../src/agent/pageLink.ts");
    const stop = startPageLink(run);
    await Bun.sleep(50);
    return stop;
  }

  test("gives answers, errors and sound files to the agent", async () => {
    const stop = await linkPage(async (name, args) => {
      if (name === "stop") throw new Error("It does not stop.");
      if (name !== "export_audio") return { value: { name, args } };
      const samples = new Float32Array(44100).fill(0.25);
      return { value: { title: "Song" }, audio: [new Blob([encodeWav({ samples, sampleRate: 44100 })])] };
    });
    // At the same time, so a mistake in the order of the answers is visible.
    const [file, notes, error] = await Promise.all([
      call("export_audio"),
      call("get_notes", { track: "a" }),
      call("stop"),
    ]);
    expect(JSON.parse(file.content[0].text)).toMatchObject({ seconds: 1, peak: 0.25 });
    expect(JSON.parse(notes.content[0].text)).toEqual({ name: "get_notes", args: { track: "a" } });
    expect(error).toMatchObject({ isError: true, content: [{ text: "It does not stop." }] });
    stop();
    await Bun.sleep(50);
    expect((await call("get_song")).content[0].text).toContain("not open");
  });

  test("a loop with a start gives two files, in the correct order", async () => {
    const wavOf = (level: number) =>
      new Blob([encodeWav({ samples: new Float32Array(4410).fill(level), sampleRate: 44100 })]);
    const stop = await linkPage(async () => ({ value: { title: "Song" }, audio: [wavOf(0.25), wavOf(0.5)] }));
    const { content } = await call("export_audio", { ending: "start-and-loop", include_audio: true });
    const facts = JSON.parse(content[0].text);
    expect(facts).toMatchObject({ peak: 0.25, start: { peak: 0.5 } });
    expect(facts.file).toEndWith(" Song.wav");
    expect(facts.start.file).toEndWith(" Song start.wav");
    expect(await Bun.file(facts.start.file).exists()).toBe(true);
    expect(content).toHaveLength(3);
    // The files of one call do not stay for the next one.
    const again = JSON.parse((await call("export_audio")).content[0].text);
    expect(again).toMatchObject({ peak: 0.25, start: { peak: 0.5 } });
    stop();
  });

  test("a song goes to a JSON file, and into the answer only on request", async () => {
    const json = '{"title":"Été ♯1"}';
    const stop = await linkPage(async () => ({ value: { title: "My / song", json } }));
    const { content } = await call("export_song");
    expect(content).toHaveLength(1);
    const { file, bytes } = JSON.parse(content[0].text);
    expect(file).toStartWith(folder);
    expect(file).toEndWith(" My  song.json");
    expect(await Bun.file(file).text()).toBe(json);
    expect(Bun.file(file).size).toBe(bytes);
    expect((await call("export_song", { include_json: true })).content[1].text).toBe(json);
    stop();
  });

  test("a song file goes to the page as text", async () => {
    const received: unknown[] = [];
    const stop = await linkPage(async (_name, args) => {
      received.push(args);
      return { value: {} };
    });
    const path = join(folder, "Mine.json");
    await Bun.write(path, '{"title":"Été"}');
    await Bun.write(join(folder, "secret.txt"), "x");
    await call("import_song", { file: path, discard_changes: true });
    await call("import_song", { json: "{}" });
    expect(received).toEqual([{ json: '{"title":"Été"}', discard_changes: true }, { json: "{}" }]);
    const errorOf = async (args: Record<string, unknown>) => {
      const { isError, content } = await call("import_song", args);
      expect(isError).toBe(true);
      return content[0].text;
    };
    expect(await errorOf({ file: "Mine.json" })).toContain("full path");
    expect(await errorOf({ file: join(folder, "secret.txt") })).toContain(".json");
    expect(await errorOf({ file: join(folder, "none.json") })).toContain("cannot find");
    expect(await errorOf({ file: path, json: "{}" })).toContain("only one");
    expect(received).toHaveLength(2);
    stop();
  });

  test("a page from another computer makes no connection", async () => {
    const stop = await linkPage(async () => ({ value: {} }), "192.168.1.5");
    expect((await call("get_song")).content[0].text).toContain("not open");
    stop();
  });
});
