// The messages between the server and an open studio page. All are JSON text, but a sound
// file is binary: it comes just before the result that it belongs to.

/** Path of the MCP endpoint, which agents use. */
export const MCP_PATH = "/mcp";

/** Path of the WebSocket on the server. */
export const LINK_PATH = "/agent-link";

/** Names of the own computer in a URL. Only programs and pages from there can take part. */
export const LOCAL_NAMES = ["localhost", "127.0.0.1", "[::1]"];

/** From the server: run a tool. */
export interface ToolCall {
  id: number;
  tool: string;
  args: unknown;
}

/** From the page. */
export type PageMessage =
  /** The user has gone to this page, so it is the one that the agent must use. */
  | { type: "active" }
  /** `hasAudio`: the last binary message is the sound file of this result. */
  | { type: "result"; id: number; value: object; hasAudio: boolean }
  | { type: "error"; id: number; message: string };
