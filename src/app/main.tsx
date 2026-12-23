// Entry point. This is the only file that chooses which sound engine is used.

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { EngineProvider } from "../applets/EngineContext.tsx";
import { createWebAudioEngine } from "../engine/webAudio.ts";
import { App } from "./App.tsx";
import "./styles.css";
import "./editor.css";

// The engine lives as long as the page, so nothing closes it.
const engine = createWebAudioEngine();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <EngineProvider engine={engine}>
      <App />
    </EngineProvider>
  </StrictMode>,
);
