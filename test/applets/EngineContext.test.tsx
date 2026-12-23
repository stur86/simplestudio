// Tests EngineContext: applets get the page's engine, and an error when there is none.
import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { cleanup, render } from "@testing-library/react";
import { EngineProvider, useEngine } from "../../src/applets/EngineContext.tsx";
import type { Engine } from "../../src/engine/engine.ts";
import { createFakeEngine } from "../../src/engine/fake.ts";

afterEach(cleanup);

/** An applet that reports the engine it gets. */
function Applet({ onEngine }: { onEngine: (engine: Engine) => void }) {
  onEngine(useEngine());
  return null;
}

describe("EngineProvider", () => {
  test("gives its engine to two children", () => {
    const engine = createFakeEngine();
    let first: Engine | undefined;
    let second: Engine | undefined;

    render(
      <EngineProvider engine={engine}>
        <Applet onEngine={(received) => (first = received)} />
        <Applet onEngine={(received) => (second = received)} />
      </EngineProvider>,
    );

    expect(first).toBe(engine);
    expect(second).toBe(engine);
  });

  // The page owns the engine, so it must stay open when the applets go away.
  test("does not close the engine when it unmounts", () => {
    const engine = createFakeEngine();
    const { unmount } = render(<EngineProvider engine={engine}>{null}</EngineProvider>);

    unmount();

    expect(engine.closed).toBe(false);
  });
});

describe("useEngine", () => {
  test("throws an error when there is no provider", () => {
    const consoleError = spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(() => render(<Applet onEngine={() => {}} />)).toThrow(
        new Error("useEngine needs an EngineProvider"),
      );
    } finally {
      consoleError.mockRestore();
    }
  });
});
