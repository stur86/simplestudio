// Entry point of the standalone program. Its own server lets agents work on the open song.

import { startPageLink } from "../agent/pageLink.ts";
import { LOCAL_NAMES, MCP_PATH } from "../agent/protocol.ts";
import { createToolRunner } from "../agent/runTool.ts";
import { createBrowserLibrary } from "./browserLibrary.ts";
import { startStudio } from "./startStudio.tsx";

const isLocal = LOCAL_NAMES.includes(location.hostname);

const { session, renderAudio } = startStudio({
  library: createBrowserLibrary(localStorage),
  agentUrl: isLocal ? new URL(MCP_PATH, location.href).href : null,
  goHome: null,
});
startPageLink(createToolRunner(session, renderAudio));
