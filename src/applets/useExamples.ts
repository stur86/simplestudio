// Plays short examples, one at a time.

import { useEffect, useRef } from "react";
import type { Engine } from "../engine/engine.ts";
import { useEngine } from "./EngineContext.tsx";

/**
 * Give a function that plays an example. Each example silences the one before it, and all are
 * silent after the component goes away.
 *
 * @returns Takes a function that starts the sound and gives the function that stops it.
 */
export function useExamples(): (start: (engine: Engine) => () => void) => void {
  const engine = useEngine();
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);
  return (start) => {
    stop.current?.();
    stop.current = start(engine);
  };
}
