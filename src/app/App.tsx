// The application: a header and one view at a time.

import { useState, type JSX } from "react";
import { Studio } from "./Studio.tsx";
import { TutorialDemo } from "./TutorialDemo.tsx";

const VIEWS = { studio: "Studio", tutorial: "Tutorial demo" } as const;
type View = keyof typeof VIEWS;

/** The whole application. */
export function App(): JSX.Element {
  const [view, setView] = useState<View>("studio");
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
      <main className="ss-app-main">{view === "studio" ? <Studio /> : <TutorialDemo />}</main>
    </>
  );
}
