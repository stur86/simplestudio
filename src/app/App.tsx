// The application: a header and one view at a time.

import { useEffect, useState, type JSX } from "react";
import { useEngine } from "../applets/EngineContext.tsx";
import { createSongStore } from "../song/store.ts";
import { loadAutosave, startAutosave } from "./autosave.ts";
import { createExampleSong } from "./exampleSong.ts";
import { createPagePlayer } from "./pagePlayer.ts";
import { Studio } from "./Studio.tsx";
import { TutorialDemo } from "./TutorialDemo.tsx";

const VIEWS = { studio: "Studio", tutorial: "Tutorial demo" } as const;
type View = keyof typeof VIEWS;

/** The whole application. */
export function App(): JSX.Element {
  const engine = useEngine();
  const [view, setView] = useState<View>("studio");
  // Here and not in the studio view, so that the song and its history stay when the
  // user looks at the tutorial.
  const [store] = useState(() => createSongStore(loadAutosave(localStorage) ?? createExampleSong()));
  const [player] = useState(() => createPagePlayer(engine, store));
  useEffect(() => startAutosave(store, localStorage), [store]);

  return (
    <>
      <header className="ss-app-header">
        <h1 className="ss-app-title">Simple Studio</h1>
        <nav className="ss-app-nav" aria-label="Views">
          {(Object.keys(VIEWS) as View[]).map((id) => (
            <button
              key={id}
              type="button"
              className="ss-tab"
              aria-current={id === view ? "page" : undefined}
              onClick={() => setView(id)}
            >
              {VIEWS[id]}
            </button>
          ))}
        </nav>
      </header>
      <main className="ss-app-main">
        {view === "studio" ? <Studio store={store} player={player} /> : <TutorialDemo />}
      </main>
    </>
  );
}
