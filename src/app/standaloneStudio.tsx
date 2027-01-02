// Entry point of the standalone program. Its own server lets agents work on the open song.

import { startPageLink } from "../agent/pageLink.ts";
import { LOCAL_NAMES, MCP_PATH } from "../agent/protocol.ts";
import { createToolRunner } from "../agent/runTool.ts";
import { createBrowserLibrary } from "./browserLibrary.ts";
import { startBrowserStudio } from "./startBrowserStudio.ts";

const isLocal = LOCAL_NAMES.includes(location.hostname);

/** Give the address for agents. */
function agentUrl(): string {
  const url = new URL(MCP_PATH, location.href);
  // An agent on Windows can first try "localhost" with IPv6. If the server is in WSL, that waits for
  // many seconds on each call.
  if (url.hostname === "localhost") url.hostname = "127.0.0.1";
  return url.href;
}

const library = createBrowserLibrary(localStorage);
const { session, renderAudio } = startBrowserStudio({
  library,
  agentUrl: isLocal ? agentUrl() : null,
  goHome: null,
});
startPageLink(createToolRunner(session, renderAudio, library));
