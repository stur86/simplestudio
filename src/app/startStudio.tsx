// Starts the studio on its page, for the website and for the standalone program. This is the
// only file that chooses the sound engine.

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { EngineProvider } from "../applets/EngineContext.tsx";
import { createWebAudioEngine } from "../engine/webAudio.ts";
import { renderSong } from "../player/renderSong.ts";
import { encodeWav } from "../player/wav.ts";
import { createSession } from "../session/session.ts";
import type { Session } from "../session/session.ts";
import { createSong } from "../song/commands.ts";
import { createSongStore } from "../song/store.ts";
import type { RenderAudio } from "../studio/ExportDialog.tsx";
import { StudioApp } from "../studio/StudioApp.tsx";
import { loadAutosave, startAutosave } from "./autosave.ts";
import { downloadFile } from "./downloadFile.ts";
import { createExampleSong } from "./exampleSong.ts";
import { createPagePlayer } from "./pagePlayer.ts";
import "./main.css";

/** Make a sound file of some bars; null if nothing can be heard in them. */
const renderAudio: RenderAudio = async (song, bars, onProgress) => {
  const createEngine = (context: BaseAudioContext) => createWebAudioEngine({ context });
  const audio = await renderSong(song, bars, createEngine, onProgress);
  return audio.samples.length > 0 ? new Blob([encodeWav(audio)], { type: "audio/wav" }) : null;
};

/** What is different between the website and the standalone program. */
export interface StartOptions {
  /** Address for AI agents; null if they cannot use this page. */
  agentUrl: string | null;
  /** Leaves the program for the homepage; null if there is no homepage. */
  goHome: (() => void) | null;
}

/** Show the studio on the page. Call it one time only. */
export function startStudio({ agentUrl, goHome }: StartOptions): {
  session: Session;
  renderAudio: RenderAudio;
} {
  // All of these live as long as the page, so nothing closes them.
  const engine = createWebAudioEngine();
  const store = createSongStore(loadAutosave(localStorage) ?? createExampleSong());
  const player = createPagePlayer(engine, store);
  const session = createSession({ store, player, engine });
  startAutosave(store, localStorage);

  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <EngineProvider engine={engine}>
        <StudioApp
          session={session}
          player={player}
          newSong={() => createSong()}
          saveFile={downloadFile}
          renderAudio={renderAudio}
          agentUrl={agentUrl}
          goHome={goHome}
        />
      </EngineProvider>
    </StrictMode>,
  );
  return { session, renderAudio };
}
