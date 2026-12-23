// Tests InstrumentApplet with a fake engine: selection, controls, playing, focus, and two applets on one page.
import { afterEach, describe, expect, test } from "bun:test";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState, type JSX } from "react";
import { EngineProvider } from "../../src/applets/EngineContext.tsx";
import {
  InstrumentApplet,
  type InstrumentAppletProps,
  type InstrumentChange,
} from "../../src/applets/InstrumentApplet.tsx";
import { createFakeEngine, type FakeEngine } from "../../src/engine/fake.ts";
import { getPreset } from "../../src/instruments/catalogue.ts";
import {
  changeControls,
  changePreset,
  createInstrument,
  resetControls,
  resolvePatch,
} from "../../src/instruments/instrument.ts";
import { InstrumentError, type Instrument } from "../../src/instruments/model.ts";
import { noteName } from "../../src/music/notes.ts";

afterEach(cleanup);

const C3 = 48;
const C4 = 60;
const BASS = createInstrument("i1", "sub-bass");
const BRIGHT_BASS = changeControls(BASS, { brightness: 0.5 });

type Options = Partial<Omit<InstrumentAppletProps, "onChange" | "onNote">> & {
  /** If false, the page ignores all changes. */
  accept?: boolean;
};

/** Render a page that owns the instrument, and record all that the applet reports. */
function setup({ instrument = BASS, accept = true, ...options }: Options = {}) {
  const engine = createFakeEngine();
  const changes: { next: Instrument; change: InstrumentChange }[] = [];
  const played: number[] = [];
  const log = logCalls(engine);

  function Page(): JSX.Element {
    const [current, setCurrent] = useState(instrument);
    return (
      <EngineProvider engine={engine}>
        <button type="button">Outside</button>
        <InstrumentApplet
          {...options}
          instrument={current}
          onChange={(next, change) => {
            log.push("onChange");
            changes.push({ next, change });
            if (accept) setCurrent(next);
          }}
          onNote={(pitch) => {
            log.push("onNote");
            played.push(pitch);
          }}
        />
      </EngineProvider>
    );
  }

  const { unmount } = render(<Page />);
  return { engine, changes, played, log, unmount };
}

/** Record the order of the resume and play calls. */
function logCalls(engine: FakeEngine): string[] {
  const log: string[] = [];
  const resume = engine.resume.bind(engine);
  const play = engine.play.bind(engine);
  engine.resume = () => {
    log.push("resume");
    return resume();
  };
  engine.play = (...args) => {
    log.push("play");
    return play(...args);
  };
  return log;
}

function section(): HTMLElement {
  return screen.getByRole("region", { name: /^Instrument: / });
}

function button(name: string): HTMLButtonElement {
  return screen.getByRole<HTMLButtonElement>("button", { name });
}

function pianoKey(pitch: number): HTMLElement {
  return button(noteName(pitch));
}

/** Names of the piano keys, in page order. */
function pianoKeys(): string[] {
  return screen
    .queryAllByRole("button")
    .map((element) => element.getAttribute("aria-label") ?? "")
    .filter((name) => /^[A-G]♯?-?\d$/.test(name));
}

/** Names of the piano keys that are shown as pressed. */
function pressedKeys(): string[] {
  return pianoKeys().filter((name) => button(name).getAttribute("aria-pressed") === "true");
}

function pointerDown(pitch: number, pointerId = 1): void {
  fireEvent.pointerDown(pianoKey(pitch), { pointerId, pointerType: "touch", button: 0, buttons: 1 });
}

function pointerUp(pointerId = 1): void {
  fireEvent.pointerUp(window, { pointerId, button: 0, buttons: 0 });
}

/** Focus an element and press a computer key there. */
function keyDown(code: string, target: HTMLElement = section(), init: KeyboardEventInit = {}): void {
  if (document.activeElement !== target) target.focus();
  fireEvent.keyDown(target, { code, ...init });
}

function keyUp(code: string, target: HTMLElement = section()): void {
  fireEvent.keyUp(target, { code });
}

function pitches(engine: FakeEngine): number[] {
  return engine.notes.map(({ note }) => note.pitch);
}

/** Pitches of the notes that have no release. */
function sounding(engine: FakeEngine): number[] {
  return engine.notes.filter(({ released }) => released === null).map(({ note }) => note.pitch);
}

function slider(name: string): HTMLInputElement {
  return screen.getByRole<HTMLInputElement>("slider", { name });
}

describe("InstrumentApplet section", () => {
  test("has the instrument's own name and can take focus", () => {
    setup({ instrument: { ...BASS, name: "My sound" } });
    expect(section().getAttribute("aria-label")).toBe("Instrument: My sound");
    expect(section().tagName).toBe("SECTION");
    expect(section().getAttribute("tabindex")).toBe("0");
    section().focus();
    expect(document.activeElement).toBe(section());
  });

  test.each([
    ["with all parts", {}],
    ["with all parts hidden", { showPicker: false, showKeyboard: false, controls: [] }],
  ])("raises unknown-preset for an invalid instrument, %s", (_name, options: Options) => {
    let error: unknown;
    try {
      setup({ ...options, instrument: { ...BASS, presetId: "no-such-preset" } });
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(InstrumentError);
    expect((error as InstrumentError).code).toBe("unknown-preset");
  });
});

describe("InstrumentApplet parts", () => {
  test("shows picker, all controls, Reset and keyboard by default", () => {
    setup();
    expect(screen.getByRole("searchbox")).toBeDefined();
    expect(screen.getAllByRole("group")).toHaveLength(4);
    expect(button("Reset")).toBeDefined();
    expect(pianoKeys()).toHaveLength(25);
  });

  test("showPicker false hides only the picker", () => {
    setup({ showPicker: false });
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(screen.queryByRole("button", { name: "Sub Bass" })).toBeNull();
    expect(screen.getAllByRole("group")).toHaveLength(4);
    expect(pianoKeys()).toHaveLength(25);
  });

  test("showKeyboard false hides the keys and the octave buttons, and ignores computer keys", () => {
    const { engine, played } = setup({ showKeyboard: false });
    expect(pianoKeys()).toEqual([]);
    expect(screen.queryByRole("button", { name: /^Octave/ })).toBeNull();
    keyDown("KeyZ");
    expect(engine.notes).toHaveLength(0);
    expect(played).toEqual([]);
  });

  test("shows only the given control groups, with Reset", () => {
    setup({ controls: ["brightness"] });
    expect(screen.getAllByRole("slider").map((s) => s.getAttribute("aria-label"))).toEqual(["Brightness"]);
    expect(button("Reset")).toBeDefined();
  });

  test("an empty list of control groups hides the controls and Reset", () => {
    setup({ controls: [] });
    expect(section().querySelector("fieldset")).toBeNull();
    expect(screen.queryByRole("button", { name: "Reset" })).toBeNull();
  });

  test("the picker offers only the given presets", () => {
    setup({ presets: ["sub-bass", "kick"] });
    expect(button("Sub Bass")).toBeDefined();
    expect(button("Kick")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Round Bass" })).toBeNull();
  });
});

describe("InstrumentApplet preset selection", () => {
  test("reports the changed instrument, and the picker shows the new preset", () => {
    const { changes } = setup({ instrument: BRIGHT_BASS });
    expect(button("Sub Bass").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(button("Round Bass"));
    expect(changes).toEqual([
      {
        next: changePreset(BRIGHT_BASS, "round-bass"),
        change: { type: "preset", presetId: "round-bass" },
      },
    ]);
    expect(button("Round Bass").getAttribute("aria-pressed")).toBe("true");
    expect(button("Sub Bass").getAttribute("aria-pressed")).toBe("false");
  });

  test("then auditions the new patch for 0.5 s, without onNote", () => {
    const { engine, log } = setup({ instrument: BRIGHT_BASS });
    engine.advance(2);
    fireEvent.click(button("Round Bass"));
    expect(log).toEqual(["onChange", "resume", "play"]);
    expect(engine.notes).toEqual([
      {
        patch: resolvePatch(changePreset(BRIGHT_BASS, "round-bass")),
        note: { pitch: getPreset("round-bass").auditionPitch, velocity: 0.8 },
        start: 2,
        released: 2.5,
      },
    ]);
  });

  test("an audition is not a held note", () => {
    // Put the audition pitch on the keyboard, or the test shows nothing.
    const pitch = getPreset("sub-bass").auditionPitch;
    const { engine } = setup();
    fireEvent.click(button("Octave down"));
    expect(pianoKeys()).toContain(noteName(pitch));

    fireEvent.click(button("Sub Bass"));
    expect(pressedKeys()).toEqual([]);
    pointerDown(pitch);
    expect(pitches(engine)).toEqual([pitch, pitch]);

    fireEvent.click(button("Octave up"));
    fireEvent.blur(window);
    expect(engine.notes.map(({ released }) => released)).toEqual([0.5, 0]);
  });
});

describe("InstrumentApplet controls", () => {
  test("reports a control change and shows the new value", () => {
    const { changes } = setup();
    fireEvent.change(slider("Brightness"), { target: { value: "1000" } });
    expect(changes).toEqual([
      {
        next: changeControls(BASS, { brightness: 1 }),
        change: { type: "controls", controls: { brightness: 1 } },
      },
    ]);
    expect(slider("Brightness").value).toBe("1000");
  });

  test("Reset is enabled only for a customised instrument, and restores the controls", () => {
    const { changes } = setup({ instrument: BRIGHT_BASS });
    expect(button("Reset").disabled).toBe(false);
    fireEvent.click(button("Reset"));
    expect(changes).toEqual([{ next: resetControls(BRIGHT_BASS), change: { type: "reset" } }]);
    expect(button("Reset").disabled).toBe(true);
  });

  test("shows and plays the old instrument when the page does not accept a change", () => {
    const { engine, changes } = setup({ accept: false });
    fireEvent.change(slider("Brightness"), { target: { value: "1000" } });
    fireEvent.click(button("Round Bass"));
    expect(changes.map(({ change }) => change.type)).toEqual(["controls", "preset"]);

    expect(slider("Brightness").value).toBe("500");
    expect(button("Reset").disabled).toBe(true);
    expect(button("Sub Bass").getAttribute("aria-pressed")).toBe("true");
    expect(section().getAttribute("aria-label")).toBe("Instrument: Sub Bass");
    pointerDown(C4);
    expect(engine.notes.at(-1)?.patch).toEqual(resolvePatch(BASS));
  });
});

describe("InstrumentApplet playing", () => {
  test("a pointer press resumes, plays the current patch, then reports the note", () => {
    const { engine, log, played } = setup({ instrument: BRIGHT_BASS });
    engine.advance(1);
    pointerDown(C4);
    expect(log).toEqual(["resume", "play", "onNote"]);
    expect(played).toEqual([C4]);
    expect(engine.notes).toEqual([
      {
        patch: resolvePatch(BRIGHT_BASS),
        note: { pitch: C4, velocity: 0.8 },
        start: 1,
        released: null,
      },
    ]);
    expect(pressedKeys()).toEqual(["C4"]);

    engine.advance(1);
    pointerUp();
    expect(engine.notes[0]?.released).toBe(2);
    expect(pressedKeys()).toEqual([]);
  });

  test("a computer key does the same, and can play again after its release", () => {
    const { engine, log, played } = setup();
    keyDown("KeyZ");
    expect(log).toEqual(["resume", "play", "onNote"]);
    expect(engine.notes[0]?.note).toEqual({ pitch: C3, velocity: 0.8 });
    expect(pressedKeys()).toEqual(["C3"]);

    engine.advance(1);
    keyUp("KeyZ");
    expect(engine.notes[0]?.released).toBe(1);
    expect(pressedKeys()).toEqual([]);

    keyDown("KeyZ");
    expect(played).toEqual([C3, C3]);
    expect(sounding(engine)).toEqual([C3]);
  });

  test("holds several pitches, and each key releases only its own", () => {
    const { engine } = setup();
    keyDown("KeyZ");
    keyDown("KeyC");
    pointerDown(C4);
    expect(pressedKeys()).toEqual(["C3", "E3", "C4"]);
    keyUp("KeyC");
    // This key holds nothing.
    keyUp("KeyX");
    expect(sounding(engine)).toEqual([C3, C4]);
  });

  test.each([
    ["key", () => keyUp("KeyZ"), () => pointerUp()],
    ["pointer", () => pointerUp(), () => keyUp("KeyZ")],
  ])("a pitch held by pointer and key is one note, and the %s can end it first", (_name, first, second) => {
    const { engine, played } = setup();
    pointerDown(C3);
    keyDown("KeyZ");
    expect(pitches(engine)).toEqual([C3]);
    expect(played).toEqual([C3]);

    engine.advance(1);
    first();
    expect(engine.notes[0]?.released).toBe(1);
    expect(pressedKeys()).toEqual([]);

    engine.advance(1);
    second();
    expect(pitches(engine)).toEqual([C3]);
    expect(engine.notes[0]?.released).toBe(1);
  });

  test("a preset change and a control change do not stop held notes", () => {
    const { engine } = setup();
    pointerDown(C4);
    fireEvent.click(button("Round Bass"));
    fireEvent.change(slider("Brightness"), { target: { value: "1000" } });
    expect(sounding(engine)).toEqual([C4]);
    expect(pressedKeys()).toEqual(["C4"]);

    pointerUp();
    expect(sounding(engine)).toEqual([]);
  });
});

describe("InstrumentApplet computer keys", () => {
  test("uses the physical key code, not the character", () => {
    const { engine } = setup();
    keyDown("KeyZ", section(), { key: "w" });
    keyDown("KeyP", section(), { key: "z" });
    expect(pitches(engine)).toEqual([C3]);
  });

  test("ignores a repeat", () => {
    const { engine } = setup();
    keyDown("KeyZ", section(), { repeat: true });
    expect(pitches(engine)).toEqual([]);
    keyDown("KeyX");
    keyDown("KeyX", section(), { repeat: true });
    expect(pitches(engine)).toEqual([50]);
  });

  test.each(["ctrlKey", "altKey", "metaKey"])("ignores a key with %s", (modifier) => {
    const { engine } = setup();
    keyDown("KeyZ", section(), { [modifier]: true });
    expect(pitches(engine)).toEqual([]);
    keyDown("KeyZ", section(), { shiftKey: true });
    expect(pitches(engine)).toEqual([C3]);
  });

  test("ignores keys in the search field and in a select, but not on other parts", () => {
    const { engine } = setup();
    keyDown("KeyZ", screen.getByRole("searchbox"));
    keyDown("KeyZ", screen.getByRole("combobox"));
    expect(pitches(engine)).toEqual([]);
    keyDown("KeyZ", slider("Brightness"));
    keyDown("KeyX", button("Sub Bass"));
    expect(pitches(engine)).toEqual([C3, 50]);
  });

  test("ignores keys while focus is outside the applet", () => {
    const { engine } = setup();
    keyDown("KeyZ", button("Outside"));
    expect(pitches(engine)).toEqual([]);
  });
});

describe("InstrumentApplet octave", () => {
  test("starts at C3..C5 and moves by 12, for the keys on screen and on the computer", () => {
    const { engine } = setup();
    expect([pianoKeys()[0], pianoKeys().at(-1)]).toEqual(["C3", "C5"]);

    fireEvent.click(button("Octave up"));
    expect([pianoKeys()[0], pianoKeys().at(-1)]).toEqual(["C4", "C6"]);
    keyDown("KeyZ");
    keyUp("KeyZ");

    fireEvent.click(button("Octave down"));
    fireEvent.click(button("Octave down"));
    expect([pianoKeys()[0], pianoKeys().at(-1)]).toEqual(["C2", "C4"]);
    keyDown("KeyZ");
    expect(pitches(engine)).toEqual([60, 36]);
  });

  test.each([
    ["Octave down", "Octave up", 2, "C1"],
    ["Octave up", "Octave down", 3, "C6"],
  ])("%s is disabled at its limit", (name, other, clicks, firstKey) => {
    setup();
    for (let i = 0; i < clicks; i++) {
      expect(button(name).disabled).toBe(false);
      fireEvent.click(button(name));
    }
    expect(pianoKeys()[0]).toBe(firstKey);
    expect(button(name).disabled).toBe(true);
    expect(button(other).disabled).toBe(false);
  });

  test("a key that goes up after an octave change does not release the pitch it would play now", () => {
    const { engine } = setup();
    keyDown("KeyZ");
    fireEvent.click(button("Octave up"));
    pointerDown(C4);
    keyUp("KeyZ");
    expect(sounding(engine)).toEqual([C4]);
  });
});

describe("InstrumentApplet releases all held notes", () => {
  /** Hold one note by key and one by pointer. */
  function hold() {
    const page = setup();
    keyDown("KeyZ");
    pointerDown(C4);
    expect(sounding(page.engine)).toEqual([C3, C4]);
    page.engine.advance(1);
    return page;
  }

  test.each<[string, (unmount: () => void) => void]>([
    ["focus goes to an element outside", () =>
      fireEvent.focusOut(section(), { relatedTarget: button("Outside") })],
    ["focus goes to nothing", () => fireEvent.focusOut(section(), { relatedTarget: null })],
    ["focus goes outside from an inner element", () =>
      fireEvent.focusOut(slider("Brightness"), { relatedTarget: button("Outside") })],
    ["the window loses focus", () => fireEvent.blur(window)],
    ["the octave goes up", () => fireEvent.click(button("Octave up"))],
    ["the octave goes down", () => fireEvent.click(button("Octave down"))],
    ["the applet unmounts", (unmount) => unmount()],
  ])("when %s", (_name, act) => {
    const { engine, unmount } = hold();
    act(unmount);
    expect(engine.notes.map(({ released }) => released)).toEqual([1, 1]);
    expect(pressedKeys()).toEqual([]);
  });

  test("but not when focus moves inside the applet", () => {
    const { engine } = hold();
    fireEvent.focusOut(section(), { relatedTarget: slider("Brightness") });
    fireEvent.focusOut(slider("Brightness"), { relatedTarget: section() });
    expect(sounding(engine)).toEqual([C3, C4]);
  });
});

describe("two InstrumentApplets with one engine", () => {
  const KICK = createInstrument("i2", "kick");

  function setupTwo() {
    const engine = createFakeEngine();
    const played: string[] = [];
    render(
      <EngineProvider engine={engine}>
        <InstrumentApplet instrument={BASS} onChange={() => {}} onNote={(p) => played.push(`bass ${p}`)} />
        <InstrumentApplet instrument={KICK} onChange={() => {}} onNote={(p) => played.push(`kick ${p}`)} />
      </EngineProvider>,
    );
    const bass = screen.getByRole("region", { name: "Instrument: Sub Bass" });
    const kick = screen.getByRole("region", { name: "Instrument: Kick" });
    return { engine, played, bass, kick };
  }

  test("keys reach only the applet with focus", () => {
    const { engine, played, bass, kick } = setupTwo();
    keyDown("KeyZ", kick);
    keyUp("KeyZ", kick);
    expect(played).toEqual(["kick 48"]);
    keyDown("KeyX", bass);
    expect(played).toEqual(["kick 48", "bass 50"]);
    expect(engine.notes.map(({ patch }) => patch)).toEqual([resolvePatch(KICK), resolvePatch(BASS)]);
  });

  test("one applet does not release the notes of the other", () => {
    const { engine, bass, kick } = setupTwo();
    fireEvent.pointerDown(within(bass).getByRole("button", { name: "C4" }), { pointerId: 1, button: 0 });
    fireEvent.pointerDown(within(kick).getByRole("button", { name: "E4" }), { pointerId: 2, button: 0 });
    fireEvent.click(within(kick).getByRole("button", { name: "Octave up" }));
    expect(sounding(engine)).toEqual([C4]);
  });
});
