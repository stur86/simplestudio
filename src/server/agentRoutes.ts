// The part of the web server for agents: the MCP endpoint, and the connection to the pages.

import type { Server, ServerWebSocket, WebSocketHandler } from "bun";
import { LINK_PATH, MCP_PATH } from "../agent/protocol.ts";
import type { Bridge } from "./bridge.ts";
import { isLocalRequest } from "./localOnly.ts";
import { handleMcp } from "./mcp.ts";
import type { McpOptions } from "./mcp.ts";

/** The longest song has a sound file of about 135 megabytes. */
const MAX_FILE_BYTES = 256 * 1024 * 1024;

type Handler = (request: Request, server: Server<undefined>) => Promise<Response | undefined>;

/** Make the routes and the WebSocket handler for `Bun.serve`. */
export function createAgentRoutes(options: McpOptions & { isEnabled?: () => boolean }): {
  routes: Record<string, Handler>;
  websocket: WebSocketHandler<undefined>;
} {
  function enabled(handle: Handler): Handler {
    return localOnly((request, server) => {
      if (options.isEnabled && !options.isEnabled()) {
        return Promise.resolve(new Response("Agent access is off in Simple Studio.", { status: 403 }));
      }
      return handle(request, server);
    });
  }

  return {
    routes: {
      [MCP_PATH]: enabled(async (request, server) => {
        // An export can be silent for longer than the server usually permits.
        server.timeout(request, 0);
        return handleMcp(request, options);
      }),
      [LINK_PATH]: enabled(async (request, server) => {
        if (server.upgrade(request)) return undefined;
        return new Response("Use a WebSocket.", { status: 426 });
      }),
    },
    websocket: { maxPayloadLength: MAX_FILE_BYTES, ...linkHandler(options.bridge) },
  };
}

/** Give the events of the pages to the bridge. */
function linkHandler(bridge: Bridge) {
  // The connection object is the same one in all events.
  return {
    open: (page: ServerWebSocket<undefined>) => bridge.connect(page),
    message: (page: ServerWebSocket<undefined>, data: string | Uint8Array) =>
      bridge.receive(page, data),
    close: (page: ServerWebSocket<undefined>) => bridge.disconnect(page),
  };
}

/** Refuse all requests that are not from this computer. */
function localOnly(handle: Handler): Handler {
  return async (request, server) => {
    const isLocal = isLocalRequest(request, server.requestIP(request)?.address);
    return isLocal ? handle(request, server) : new Response("Forbidden", { status: 403 });
  };
}
