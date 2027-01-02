// Tests the text that tells why the program cannot start.
import { expect, test } from "bun:test";
import { startFailureText } from "../../src/server/startFailure.ts";

const inUse = Object.assign(new Error("Failed to start server."), { code: "EADDRINUSE" });

test("a port that is not free gives its number, and how to use another one", () => {
  const text = startFailureText(inUse, {}, true);
  expect(text).toContain("another program uses port 3000");
  expect(text).toContain("$env:PORT=3001; .\\simple-studio.exe");
  expect(startFailureText(inUse, { PORT: "3001" }, false)).toContain("PORT=3002 ./simple-studio");
});

test("another error keeps its own message", () => {
  expect(startFailureText(new Error("No memory"), {}, true)).toBe("Simple Studio cannot start.\nNo memory");
});

test("the program tells that its port is not free, and stops", async () => {
  using other = Bun.serve({ port: 0, fetch: () => new Response() });
  const program = Bun.spawn(["bun", `${import.meta.dir}/../../src/server.ts`], {
    env: { ...process.env, PORT: String(other.port), BUN_PORT: undefined },
    stdout: "ignore",
    stderr: "pipe",
  });
  expect(await new Response(program.stderr).text()).toStartWith(
    `Simple Studio cannot start, because another program uses port ${other.port}.`,
  );
  expect(await program.exited).toBe(1);
});

test("the desktop worker uses a free loopback port when its preferred port is busy", async () => {
  using other = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response("original") });
  // Bun reads its default port at process startup. Run the worker in a fresh
  // process so the test cannot accidentally use the test runner's own port.
  const entry = new URL("../../src/desktopServer.ts", import.meta.url).href;
  const program = Bun.spawn(["bun", "-e", `
    const worker = new Worker(new URL(${JSON.stringify(entry)}));
    worker.onmessage = async ({ data }) => {
      const url = new URL(data);
      const response = await fetch(new URL("/mcp", url));
      console.log(url.hostname, url.port, response.status);
      worker.terminate();
    };
  `], {
    env: { ...process.env, PORT: String(other.port), BUN_PORT: undefined },
    stdout: "pipe",
    stderr: "inherit",
  });
  const output = await new Response(program.stdout).text();
  expect(await program.exited).toBe(0);
  const result = output.match(/127\.0\.0\.1 (\d+) 403/);
  expect(result).not.toBeNull();
  expect(Number(result?.[1])).toBeGreaterThan(0);
  expect(Number(result?.[1])).not.toBe(other.port);
});
