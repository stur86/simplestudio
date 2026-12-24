// Entry point of the program. This is the only file that chooses the sound engine.

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { startPageLink } from "../agent/pageLink.ts";
import { LOCAL_NAMES, MCP_PATH } from "../agent/protocol.ts";
import { createToolRunner } from "../agent/runTool.ts";
import { EngineProvider } from "../applets/EngineContext.tsx";
import { createWebAudioEngine } from "../engine/webAudio.ts";
import { renderSong } from "../player/renderSong.ts";
import { encodeWav } from "../player/wav.ts";
import { createSession } from "../session/session.ts";
import { createSong } from "../song/commands.ts";
import { createSongStore } from "../song/store.ts";
import type { RenderAudio } from "../studio/ExportDialog.tsx";
import { StudioApp } from "../studio/StudioApp.tsx";
import { loadAutosave, startAutosave } from "./autosave.ts";
import { downloadFile } from "./downloadFile.ts";
import { createExampleSong } from "./exampleSong.ts";
import { createPagePlayer } from "./pagePlayer.ts";
import "./main.css";

// All of these live as long as the page, so nothing closes them.
const engine = createWebAudioEngine();
const store = createSongStore(loadAutosave(localStorage) ?? createExampleSong());
const player = createPagePlayer(engine, store);
const session = createSession({ store, player, engine });
startAutosave(store, localStorage);

/** Make a sound file of some bars; null if nothing can be heard in them. */
const renderAudio: RenderAudio = async (song, bars, onProgress) => {
  const createEngine = (context: BaseAudioContext) => createWebAudioEngine({ context });
  const audio = await renderSong(song, bars, createEngine, onProgress);
  return audio.samples.length > 0 ? new Blob([encodeWav(audio)], { type: "audio/wav" }) : null;
};

startPageLink(createToolRunner(session, renderAudio));
const isLocal = LOCAL_NAMES.includes(location.hostname);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <EngineProvider engine={engine}>
      <StudioApp
        session={session}
        player={player}
        newSong={() => createSong()}
        saveFile={downloadFile}
        renderAudio={renderAudio}
        agentUrl={isLocal ? new URL(MCP_PATH, location.href).href : null}
        // Relative, so that the pages also work in a folder of another site.
        goHome={() => location.assign("./")}
      />
    </EngineProvider>
  </StrictMode>,
);
