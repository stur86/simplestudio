// Sends the calls of agents to an open studio page, and gives back its answers.

import type { PageMessage, ToolCall } from "../agent/protocol.ts";

/** Time that a page has for one call, in milliseconds. The export of a long song is slow. */
const CALL_TIME = 10 * 60_000;

/** One open page. */
export interface PageConnection {
  send(text: string): void;
}

/** The answer of a page. */
export interface PageAnswer {
  value: object;
  /** The bytes of each WAV file; empty for most tools. */
  audio: Uint8Array[];
}

/** Knows all open pages. The functions work without `this`. */
export interface Bridge {
  connect(page: PageConnection): void;
  disconnect(page: PageConnection): void;
  /** Take a message of a page. */
  receive(page: PageConnection, message: string | Uint8Array): void;
  /**
   * Run a tool in the page that the user used last.
   *
   * @throws Error with a text for the agent: there is no page, or the page refused the call.
   */
  call(tool: string, args: unknown): Promise<PageAnswer>;
}

/** A call without an answer. */
interface OpenCall {
  page: PageConnection;
  resolve: (answer: PageAnswer) => void;
  reject: (reason: Error) => void;
}

/** Make a bridge without pages. */
export function createBridge(options: { callTime?: number } = {}): Bridge {
  const { callTime = CALL_TIME } = options;
  /** The page that the user used last is at the end. */
  let pages: PageConnection[] = [];
  /** The sound files of each page, until their result comes. */
  const files = new WeakMap<PageConnection, Uint8Array[]>();
  const calls = new Map<number, OpenCall>();
  let lastId = 0;

  /** End a call, if it is still open. */
  function finish(id: number, page: PageConnection, end: (call: OpenCall) => void): void {
    const call = calls.get(id);
    if (call?.page !== page) return;
    calls.delete(id);
    end(call);
  }

  /** Remove a page. Its open calls will get no answer. */
  function disconnect(page: PageConnection): void {
    pages = pages.filter((other) => other !== page);
    for (const [id, call] of calls) {
      if (call.page !== page) continue;
      calls.delete(id);
      call.reject(new Error("The user closed or loaded the studio page during this call."));
    }
  }

  /** Take a message of a page. */
  function receive(page: PageConnection, data: string | Uint8Array): void {
    if (typeof data !== "string") {
      files.set(page, [...(files.get(page) ?? []), data]);
      return;
    }
    const message = JSON.parse(data) as PageMessage;
    if (message.type === "active") {
      pages = [...pages.filter((other) => other !== page), page];
    } else if (message.type === "error") {
      finish(message.id, page, ({ reject }) => reject(new Error(message.message)));
    } else {
      const audio = message.audioCount > 0 ? (files.get(page) ?? []) : [];
      files.delete(page);
      finish(message.id, page, ({ resolve }) => resolve({ value: message.value, audio }));
    }
  }

  /** Run a tool in the last used page. */
  function call(tool: string, args: unknown): Promise<PageAnswer> {
    const page = pages.at(-1);
    if (!page) {
      const reason = "Simple Studio is not open in a browser. Ask the user to open it.";
      return Promise.reject(new Error(reason));
    }
    lastId += 1;
    const id = lastId;
    return new Promise<PageAnswer>((resolve, reject) => {
      const timer = setTimeout(() => {
        finish(id, page, (open) => open.reject(new Error("The studio page gave no answer.")));
      }, callTime);
      calls.set(id, {
        page,
        resolve: (answer) => {
          clearTimeout(timer);
          resolve(answer);
        },
        reject: (reason) => {
          clearTimeout(timer);
          reject(reason);
        },
      });
      page.send(JSON.stringify({ id, tool, args } satisfies ToolCall));
    });
  }

  return {
    // A new page is the one that the user looks at, as a rule.
    connect: (page) => {
      pages = [...pages, page];
    },
    disconnect,
    receive,
    call,
  };
}
