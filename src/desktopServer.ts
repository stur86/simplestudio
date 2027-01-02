// Desktop worker. Only this build includes native file access.
import { homedir } from "node:os";
import { join } from "node:path";
import studio from "../desktop.html";
import { desktopFiles } from "./desktop/files.ts";
import { isLocalRequest } from "./server/localOnly.ts";
import { serveStudio } from "./server/serveStudio.ts";

const token = crypto.randomUUID();
const files = desktopFiles(join(homedir(), ".config", "simple-studio", "theme"));
let agentsEnabled = false;
const server = serveStudio(studio, {
  agentsEnabled: () => agentsEnabled,
  async files(request, server) {
    if (request.method !== "POST" || request.headers.get("X-Studio-Window") !== token ||
        !isLocalRequest(request, server.requestIP(request)?.address)) {
      return new Response(null, { status: 403 });
    }
    if (new URL(request.url).pathname === "/desktop/agents") {
      const command = await request.text();
      if (command === "start") agentsEnabled = true;
      else if (command === "stop") agentsEnabled = false;
      else return new Response("Unknown agent command.", { status: 400 });
      return Response.json(agentsEnabled);
    }
    server.timeout(request, 0);
    return files(request);
  },
});
// Fragments stay in the window and never enter the HTTP request or server logs.
postMessage(server.url.href + "#" + token);
