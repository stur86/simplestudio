// The MCP endpoint: the standard way for an agent to find and use the tools.

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { version } from "../../package.json";
import { INSTRUCTIONS, TOOLS } from "../agent/tools.ts";
import type { ToolArgs, ToolName } from "../agent/tools.ts";
import { measureWav } from "../player/wav.ts";
import type { Bridge, PageAnswer } from "./bridge.ts";
import { saveExport } from "./exports.ts";

/** The longest sound that an answer can have, in seconds. More is too large for an agent. */
const MAX_ANSWER_SECONDS = 60;

/** What the endpoint needs. */
export interface McpOptions {
  bridge: Bridge;
  /** Folder for the sound files. */
  exportsFolder: string;
}

/** Answer one request of an agent. */
export async function handleMcp(request: Request, options: McpOptions): Promise<Response> {
  // The server has nothing to tell without a question, so there are no other streams.
  if (request.method !== "POST") {
    return new Response("Use POST.", { status: 405, headers: { Allow: "POST" } });
  }
  // Without a session id, each request has its own server. The state is all in the page, so
  // an agent can continue after a restart of this program.
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  await createMcpServer(options).connect(transport);
  return transport.handleRequest(request);
}

/** Make a server with all tools. */
function createMcpServer(options: McpOptions): McpServer {
  const server = new McpServer(
    { name: "simple-studio", title: "Simple Studio", version },
    { instructions: INSTRUCTIONS },
  );
  for (const name of Object.keys(TOOLS) as ToolName[]) {
    const { description, input, ...hints } = TOOLS[name];
    const annotations = {
      readOnlyHint: "isReadOnly" in hints,
      // The user can undo all changes.
      destructiveHint: false,
      openWorldHint: false,
    };
    server.registerTool(name, { description, inputSchema: input, annotations }, (args: unknown) =>
      runTool(name, args, options),
    );
  }
  return server;
}

/** Run a tool in the page, and make the answer for the agent. */
async function runTool(name: ToolName, args: unknown, options: McpOptions): Promise<CallToolResult> {
  try {
    const answer = await options.bridge.call(name, args);
    if (answer.audio.length > 0) {
      return await audioResult(answer, args as ToolArgs<"export_audio">, options.exportsFolder);
    }
    return textResult(answer.value);
  } catch (reason) {
    const text = reason instanceof Error ? reason.message : String(reason);
    return { content: [{ type: "text", text }], isError: true };
  }
}

/** Put the sound files on the disk, and in the answer if the agent wants that. */
async function audioResult(
  { value, audio }: PageAnswer,
  args: ToolArgs<"export_audio">,
  folder: string,
): Promise<CallToolResult> {
  const { title } = value as { title: string };
  const [main, start] = audio;
  const facts = {
    ...(await saveAndMeasure(folder, title, main!)),
    ...(start && { start: await saveAndMeasure(folder, `${title || "song"} start`, start) }),
  };
  if (!args.include_audio) return textResult(facts);
  if (facts.seconds + (facts.start?.seconds ?? 0) > MAX_ANSWER_SECONDS) {
    const hint = `The sound is longer than ${MAX_ANSWER_SECONDS} seconds, so it is only on the disk.`;
    return textResult({ ...facts, hint });
  }
  const sounds = audio.map((wav) => {
    const data = Buffer.from(wav.buffer, wav.byteOffset, wav.byteLength).toString("base64");
    return { type: "audio", data, mimeType: "audio/wav" } as const;
  });
  return { content: [...textResult(facts).content, ...sounds] };
}

/** Put one sound file on the disk, and tell the agent about it. */
async function saveAndMeasure(folder: string, title: string, wav: Uint8Array) {
  const file = await saveExport(folder, title, wav);
  const { seconds, peak, meanDb } = measureWav(wav);
  return { file, seconds, peak, mean_level_db: meanDb };
}

/** Make an answer from data. */
function textResult(value: object): CallToolResult {
  return { content: [{ type: "text", text: JSON.stringify(value) }] };
}
