// Entry point of the program. This is the only file that chooses the sound engine.

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { EngineProvider } from "../applets/EngineContext.tsx";
import { createWebAudioEngine } from "../engine/webAudio.ts";
import { createSession } from "../session/session.ts";
import { createSong } from "../song/commands.ts";
import { createSongStore } from "../song/store.ts";
import { StudioApp } from "../studio/StudioApp.tsx";
import { loadAutosave, startAutosave } from "./autosave.ts";
import { downloadText } from "./downloadText.ts";
import { createExampleSong } from "./exampleSong.ts";
import { createPagePlayer } from "./pagePlayer.ts";
import "./base.css";
import "./applets.css";
import "./editor.css";
import "./studio.css";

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
        saveFile={downloadText}
        // Relative, so that the pages also work in a folder of another site.
        goHome={() => location.assign("./")}
      />
    </EngineProvider>
  </StrictMode>,
);
