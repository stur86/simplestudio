// Server of the standalone program: the studio, and the connection for agents.
import { homedir } from "node:os";
import { join } from "node:path";
import studio from "../standalone.html";
import { MCP_PATH } from "./agent/protocol.ts";
import { createAgentRoutes } from "./server/agentRoutes.ts";
import { createBridge } from "./server/bridge.ts";
import type { Bridge } from "./server/bridge.ts";
import { stopAtStart } from "./server/startFailure.ts";

// `bun --hot` runs this file again after a change, but the pages stay connected. Thus the
// object that knows them must stay too.
const kept = globalThis as { studioBridge?: Bridge };
kept.studioBridge ??= createBridge();

const agent = createAgentRoutes({
  bridge: kept.studioBridge,
  exportsFolder: join(homedir(), ".cache", "simple-studio", "exports"),
});

/** Start the server. If the port is not free, tell the user what to do. */
function startServer() {
  try {
    return Bun.serve({
      hostname: Bun.isMainThread ? undefined : "127.0.0.1",
      routes: { "/": studio, ...agent.routes },
      websocket: agent.websocket,
    });
  } catch (error) {
    return stopAtStart(error);
  }
}

const server = startServer();

// Terminals turn a plain URL into a clickable link.
console.log(`Simple Studio is running at ${server.url}`);
// Not "localhost": some agents on Windows then first wait for an IPv6 address that does not answer.
console.log(`Agents can connect to http://127.0.0.1:${server.port}${MCP_PATH} (MCP)`);

if (!Bun.isMainThread) postMessage(server.url.href);
