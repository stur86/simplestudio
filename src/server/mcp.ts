// The MCP endpoint: the standard way for an agent to find and use the tools.

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { version } from "../../package.json";
import { FILE_INSTRUCTIONS, INSTRUCTIONS, TOOLS } from "../agent/tools.ts";
import type { ToolArgs, ToolName } from "../agent/tools.ts";
import { measureWav } from "../player/wav.ts";
import type { Bridge, PageAnswer } from "./bridge.ts";
import { readSongFile, saveExport } from "./exports.ts";

/** The longest sound that an answer can have, in seconds. More is too large for an agent. */
const MAX_ANSWER_SECONDS = 60;

/** What the endpoint needs. */
export interface McpOptions {
  bridge: Bridge;
  desktop?: boolean;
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
    { instructions: options.desktop ? FILE_INSTRUCTIONS : INSTRUCTIONS },
  );
  for (const name of Object.keys(TOOLS) as ToolName[]) {
    if (options.desktop && ["list_songs", "save_song", "open_song", "delete_song", "check_storage"].includes(name)) continue;
    const { description, input, ...hints } = TOOLS[name];
    const annotations = {
      readOnlyHint: "isReadOnly" in hints,
      // The user can undo the changes of the song.
      destructiveHint: "isDestructive" in hints,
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
    const isImport = name === "import_song";
    const pageArgs = isImport ? await withSongText(args as ToolArgs<"import_song">) : args;
    const answer = await options.bridge.call(name, pageArgs);
    if (answer.audio.length > 0) {
      return await audioResult(answer, args as ToolArgs<"export_audio">, options.exportsFolder);
    }
    if (name === "export_song") {
      return await songResult(answer, args as ToolArgs<"export_song">, options.exportsFolder);
    }
    return textResult(answer.value);
  } catch (reason) {
    const text = reason instanceof Error ? reason.message : String(reason);
    return { content: [{ type: "text", text }], isError: true };
  }
}

/** Put the text of a song file into the arguments, because the page cannot read the disk. */
async function withSongText({ file, ...args }: ToolArgs<"import_song">): Promise<ToolArgs<"import_song">> {
  if (file === undefined) return args;
  if (args.json !== undefined) throw new Error("Give only one of `file` and `json`.");
  return { ...args, json: await readSongFile(file) };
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

/** Put the song file on the disk, and in the answer if the agent wants that. */
async function songResult(
  { value }: PageAnswer,
  args: ToolArgs<"export_song">,
  folder: string,
): Promise<CallToolResult> {
  const { title, json } = value as { title: string; json: string };
  const file = await saveExport(folder, title, "json", json);
  const facts = textResult({ file, bytes: Buffer.byteLength(json) });
  // The text of the file as it is, so that the agent can write it to a file of its own.
  return args.include_json ? { content: [...facts.content, { type: "text", text: json }] } : facts;
}

/** Put one sound file on the disk, and tell the agent about it. */
async function saveAndMeasure(folder: string, title: string, wav: Uint8Array) {
  const file = await saveExport(folder, title, "wav", wav);
  const { seconds, peak, meanDb } = measureWav(wav);
  return { file, seconds, peak, mean_level_db: meanDb };
}

/** Make an answer from data. */
function textResult(value: object): CallToolResult {
  return { content: [{ type: "text", text: JSON.stringify(value) }] };
}
