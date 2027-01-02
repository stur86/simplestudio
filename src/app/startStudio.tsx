// Starts the studio on its page, for the website and for the standalone program. This is the
// only file that chooses the sound engine.

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { EngineProvider } from "../applets/EngineContext.tsx";
import { createWebAudioEngine, webAudioOfflineSound } from "../engine/webAudio.ts";
import { renderSong } from "../player/renderSong.ts";
import { encodeWav } from "../player/wav.ts";
import { createSession } from "../session/session.ts";
import type { Session } from "../session/session.ts";
import { createSong } from "../song/commands.ts";
import type { Song } from "../song/model.ts";
import { createSongStore } from "../song/store.ts";
import type { RenderAudio } from "../studio/ExportDialog.tsx";
import { StudioApp, type StudioAppProps } from "../studio/StudioApp.tsx";
import { createPagePlayer } from "./pagePlayer.ts";
import { createSoundInput } from "./soundInput.ts";
import "./main.css";

/** Make the sound files of some bars; null if nothing can be heard in them. */
const renderAudio: RenderAudio = async (song, bars, ending, onProgress) => {
  const audio = await renderSong(song, bars, ending, webAudioOfflineSound, onProgress);
  const { samples, start, sampleRate } = audio;
  const toFile = (part: Float32Array) => new Blob([encodeWav({ samples: part, sampleRate })], { type: "audio/wav" });
  if (samples.length === 0) return null;
  return { main: toFile(samples), ...(start && { start: toFile(start) }) };
};

/** What is different between the website and the standalone program. */
export interface StartOptions extends Pick<StudioAppProps, "library" | "saveFile" | "themeStorage" | "recovery" | "agentControl"> {
  /** A song explicitly sent from the tutorial. */
  offeredSong?: Song | null;
  /** Address for AI agents; null if they cannot use this page. */
  agentUrl: string | null;
  /** Leaves the program for the homepage; null if there is no homepage. */
  goHome: (() => void) | null;
}

/** Show the studio on the page. Call it one time only. */
export function startStudio({ library, agentUrl, goHome, offeredSong, recovery, saveFile, themeStorage, agentControl }: StartOptions): {
  session: Session;
  renderAudio: RenderAudio;
} {
  // All of these live as long as the page, so nothing closes them.
  const engine = createWebAudioEngine();
  const store = createSongStore(offeredSong ?? createSong());
  const player = createPagePlayer(engine, store);
  const session = createSession({ store, player, engine });

  const soundInput = createSoundInput();
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <EngineProvider engine={engine}>
        <StudioApp
          session={session}
          recovery={recovery}
          player={player}
          newSong={() => createSong()}
          library={library}
          saveFile={saveFile}
          themeStorage={themeStorage}
          renderAudio={renderAudio}
          soundInput={soundInput}
          agentUrl={agentUrl}
          agentControl={agentControl}
          goHome={goHome}
        />
      </EngineProvider>
    </StrictMode>,
  );
  return { session, renderAudio };
}
