// Development and production server for the two pages, and for agents.
import { homedir } from "node:os";
import { join } from "node:path";
import home from "../index.html";
import studio from "../studio.html";
import { MCP_PATH } from "./agent/protocol.ts";
import { createAgentRoutes } from "./server/agentRoutes.ts";
import { createBridge } from "./server/bridge.ts";
import type { Bridge } from "./server/bridge.ts";

// `bun --hot` runs this file again after a change, but the pages stay connected. Thus the
// object that knows them must stay too.
const kept = globalThis as { studioBridge?: Bridge };
kept.studioBridge ??= createBridge();

const agent = createAgentRoutes({
  bridge: kept.studioBridge,
  exportsFolder: join(homedir(), ".cache", "simple-studio", "exports"),
});

const server = Bun.serve({
  routes: { "/": home, "/studio.html": studio, ...agent.routes },
  websocket: agent.websocket,
});

// Terminals turn a plain URL into a clickable link.
console.log(`Simple Studio is running at ${server.url}`);
console.log(`Agents can connect to ${new URL(MCP_PATH, server.url)} (MCP)`);
