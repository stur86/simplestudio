// Server of the standalone program: the studio, and the connection for agents.
import { homedir } from "node:os";
import { join } from "node:path";
import type { HTMLBundle, Server } from "bun";
import { MCP_PATH } from "../agent/protocol.ts";
import { createAgentRoutes } from "./agentRoutes.ts";
import { createBridge } from "./bridge.ts";
import type { Bridge } from "./bridge.ts";
import { stopAtStart } from "./startFailure.ts";

// `bun --hot` runs this file again after a change, but the pages stay connected. Thus the
// object that knows them must stay too.
const kept = globalThis as { studioBridge?: Bridge };
kept.studioBridge ??= createBridge();

type FileHandler = (request: Request, server: Server<undefined>) => Response | Promise<Response>;

export function serveStudio(studio: HTMLBundle, desktop?: { files: FileHandler; agentsEnabled(): boolean }) {
  const files = desktop?.files;
  const agent = createAgentRoutes({
    bridge: kept.studioBridge!,
    exportsFolder: join(homedir(), ".cache", "simple-studio", "exports"),
    desktop: !!desktop,
    isEnabled: desktop?.agentsEnabled,
  });
  const server = startServer();
  console.log(`Simple Studio is running at ${server.url}`);
  if (!desktop) console.log(`Agents can connect to http://127.0.0.1:${server.port}${MCP_PATH} (MCP)`);
  return server;

  function listen(port?: number) {
    return Bun.serve({
      // Omit the port on the first attempt so Bun honours PORT and its other defaults.
      ...(port !== undefined && { port }),
      hostname: files ? "127.0.0.1" : undefined,
      maxRequestBodySize: files ? 256 * 1024 * 1024 : undefined,
      routes: { "/": studio, ...agent.routes, "/desktop/*": files ?? false },
      websocket: agent.websocket,
    });
  }

  function startServer() {
    try {
      return listen();
    } catch (error) {
      // The browser version needs a stable origin for its library. Desktop windows
      // can use any port. Let the OS select and bind it in a single operation.
      if (!desktop || (error as NodeJS.ErrnoException)?.code !== "EADDRINUSE") return stopAtStart(error);
      try {
        return listen(0);
      } catch (retryError) {
        return stopAtStart(retryError);
      }
    }
  }
}
