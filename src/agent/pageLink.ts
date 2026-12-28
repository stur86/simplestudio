// Connects an open studio page to its server, so that an agent can use the page.

import { LINK_PATH, LOCAL_NAMES } from "./protocol.ts";
import type { PageMessage, ToolCall } from "./protocol.ts";
import type { RunTool } from "./runTool.ts";
import type { ToolName } from "./tools.ts";

/** Time before a new try after the server has gone, in milliseconds. */
const RETRY_DELAY = 2000;

/**
 * Connect the page to the server that it came from, and run the tools that arrive.
 *
 * Nothing occurs if the page is not from the own computer. If the first try fails, the
 * server has no part for agents, for example because it only gives files: there is no
 * second try. After a good connection, the page always tries to get it back.
 *
 * @returns A function that ends the connection.
 */
export function startPageLink(run: RunTool): () => void {
  if (!LOCAL_NAMES.includes(location.hostname)) return () => {};

  let socket: WebSocket | null = null;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let isEnded = false;
  let wasOpen = false;

  /** Send a message, if the connection is still there. */
  function send(message: PageMessage, target = socket): void {
    if (target?.readyState === WebSocket.OPEN) target.send(JSON.stringify(message));
  }

  /** Tell the server that the user is on this page. */
  function reportActive(): void {
    send({ type: "active" });
  }

  /** Run one tool and send the answer to the connection that it came from. */
  async function answer({ id, tool, args }: ToolCall, target: WebSocket): Promise<void> {
    try {
      const { value, audio } = await run(tool as ToolName, args);
      const files = await Promise.all((audio ?? []).map((file) => file.arrayBuffer()));
      // No other message can come between these: there is no wait here.
      for (const file of files) if (target.readyState === WebSocket.OPEN) target.send(file);
      send({ type: "result", id, value, audioCount: files.length }, target);
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : String(reason);
      send({ type: "error", id, message }, target);
    }
  }

  /** Open the connection. */
  function connect(): void {
    const url = new URL(LINK_PATH, location.href);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    const opened = new WebSocket(url);
    socket = opened;
    opened.addEventListener("open", () => {
      wasOpen = true;
      if (document.hasFocus()) reportActive();
    });
    opened.addEventListener("message", ({ data }) => {
      void answer(JSON.parse(String(data)) as ToolCall, opened);
    });
    opened.addEventListener("close", () => {
      if (!isEnded && wasOpen) retry = setTimeout(connect, RETRY_DELAY);
    });
  }

  connect();
  addEventListener("focus", reportActive);

  return () => {
    isEnded = true;
    clearTimeout(retry);
    removeEventListener("focus", reportActive);
    socket?.close();
  };
}
