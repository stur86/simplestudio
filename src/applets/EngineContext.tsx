// Gives every applet on a page the same sound engine.

import { createContext, useContext } from "react";
import type { JSX, ReactNode } from "react";
import type { Engine } from "../engine/engine.ts";

/** The page's engine, or null where no provider is above the component. */
const EngineContext = createContext<Engine | null>(null);

/**
 * Provide an engine to all applets inside. The page creates the engine and
 * closes it; the provider does neither.
 */
export function EngineProvider(props: { engine: Engine; children: ReactNode }): JSX.Element {
  return <EngineContext value={props.engine}>{props.children}</EngineContext>;
}

/**
 * Get the page's engine.
 *
 * @throws Error if there is no EngineProvider above the component.
 */
export function useEngine(): Engine {
  const engine = useContext(EngineContext);
  if (engine === null) {
    throw new Error("useEngine needs an EngineProvider");
  }
  return engine;
}
