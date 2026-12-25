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
