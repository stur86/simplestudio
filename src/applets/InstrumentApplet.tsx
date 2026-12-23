// The complete instrument applet: picker, controls and keyboard in one part
// that any page can embed.

import { useRef, useState } from "react";
import type { FocusEvent, JSX, KeyboardEvent } from "react";
import type { Engine, NoteHandle } from "../engine/engine.ts";
import { getPreset } from "../instruments/catalogue.ts";
import {
  changeControls,
  changePreset,
  isCustomised,
  resetControls,
  resolvePatch,
} from "../instruments/instrument.ts";
import type { Controls, Instrument } from "../instruments/model.ts";
import { useEngine } from "./EngineContext.tsx";
import { InstrumentControls } from "./InstrumentControls.tsx";
import type { ControlGroup } from "./InstrumentControls.tsx";
import { InstrumentPicker } from "./InstrumentPicker.tsx";
import { Keyboard } from "./Keyboard.tsx";
import { pitchForKey } from "./keyMap.ts";
import { useHeldNotes } from "./useHeldNotes.ts";

/** What the user did to the instrument. */
export type InstrumentChange =
  | { type: "preset"; presetId: string }
  | { type: "controls"; controls: Partial<Controls> }
  | { type: "reset" };

/** Properties of `InstrumentApplet`. */
export interface InstrumentAppletProps {
  /** The instrument to show. The page owns it. */
  instrument: Instrument;
  /** Called with the new instrument, and with what the user did. */
  onChange: (next: Instrument, change: InstrumentChange) => void;
  /** Called when the user plays a note, but not for the example after a selection. */
  onNote?: (pitch: number) => void;
  /** Ids of the presets to offer. Default: all. */
  presets?: readonly string[];
  /** Control groups to show. Default: all; an empty list hides the controls. */
  controls?: readonly ControlGroup[];
  /** Default true. */
  showPicker?: boolean;
  /** Default true. If false, computer keys play no notes. */
  showKeyboard?: boolean;
}

/** Velocity of every note that the applet plays, 0..1. */
const VELOCITY = 0.8;

/** Time in seconds that the example note is held after a preset is selected. */
const AUDITION_TIME = 0.5;

const OCTAVE = 12;

/** Pitches on the keyboard above its first key: two octaves. */
const KEYBOARD_SPAN = 2 * OCTAVE;

/** First key of a new applet: C3. */
const INITIAL_FIRST_PITCH = 48;

/** Limits of the first key. */
const LOWEST_FIRST_PITCH = 24;
const HIGHEST_FIRST_PITCH = 84;

/** Permit sound, then start a note of the instrument. */
function startNote(engine: Engine, instrument: Instrument, pitch: number): NoteHandle {
  // Not awaited: `play` is legal before `resume` finishes, and a wait adds delay.
  engine.resume().catch((error: unknown) => {
    console.error("The sound engine did not start.", error);
  });
  return engine.play(resolvePatch(instrument), { pitch, velocity: VELOCITY });
}

/** Play a short example of the instrument. */
function audition(engine: Engine, instrument: Instrument): void {
  const { auditionPitch } = getPreset(instrument.presetId);
  startNote(engine, instrument, auditionPitch).release(engine.now() + AUDITION_TIME);
}

/** Tell if the element uses letter keys itself: a search field or a select. */
function takesLetterKeys(target: EventTarget): boolean {
  return target instanceof Element && target.matches('input[type="search"], select');
}

/** Tell if a keydown can play a note. */
function isPlayingKey(event: KeyboardEvent): boolean {
  const hasModifier = event.ctrlKey || event.altKey || event.metaKey;
  return !event.repeat && !hasModifier && !takesLetterKeys(event.target);
}

/** The buttons that move the keyboard by an octave. */
function OctaveButtons(props: {
  firstPitch: number;
  onMove: (firstPitch: number) => void;
}): JSX.Element {
  const { firstPitch, onMove } = props;
  return (
    <div className="ss-octave">
      <button
        type="button"
        className="ss-button ss-octave-button"
        disabled={firstPitch <= LOWEST_FIRST_PITCH}
        onClick={() => onMove(firstPitch - OCTAVE)}
      >
        Octave down
      </button>
      <button
        type="button"
        className="ss-button ss-octave-button"
        disabled={firstPitch >= HIGHEST_FIRST_PITCH}
        onClick={() => onMove(firstPitch + OCTAVE)}
      >
        Octave up
      </button>
    </div>
  );
}

/**
 * Let the user select, change and play an instrument. The applet keeps no copy
 * of the instrument: if the page does not accept a change, nothing changes.
 * Needs an `EngineProvider` above it.
 */
export function InstrumentApplet(props: InstrumentAppletProps): JSX.Element {
  const { instrument, onChange, onNote, presets, controls } = props;
  const { showPicker = true, showKeyboard = true } = props;
  const showControls = controls === undefined || controls.length > 0;

  const engine = useEngine();
  const sectionRef = useRef<HTMLElement>(null);
  const [firstPitch, setFirstPitch] = useState(INITIAL_FIRST_PITCH);
  const held = useHeldNotes((pitch) => startNote(engine, instrument, pitch));
  // Always calculated, so that an invalid instrument is found in every layout.
  const canReset = isCustomised(instrument);

  /** Report the selected preset, and let the user hear it. */
  function selectPreset(presetId: string): void {
    const next = changePreset(instrument, presetId);
    onChange(next, { type: "preset", presetId });
    audition(engine, next);
  }

  function editControls(changes: Partial<Controls>): void {
    onChange(changeControls(instrument, changes), { type: "controls", controls: changes });
  }

  function reset(): void {
    keepFocus();
    onChange(resetControls(instrument), { type: "reset" });
  }

  function moveKeyboard(newFirstPitch: number): void {
    held.releaseAll();
    if (newFirstPitch <= LOWEST_FIRST_PITCH || newFirstPitch >= HIGHEST_FIRST_PITCH) keepFocus();
    setFirstPitch(newFirstPitch);
  }

  /**
   * Move the focus from a button that becomes disabled to the section. A
   * disabled button loses the focus, and then the computer keys play nothing.
   */
  function keepFocus(): void {
    const section = sectionRef.current;
    if (section?.contains(document.activeElement)) section.focus({ preventScroll: true });
  }

  function pressPitch(pitch: number): void {
    if (held.press(pitch)) onNote?.(pitch);
  }

  function handleKeyDown(event: KeyboardEvent): void {
    if (!showKeyboard || !isPlayingKey(event)) return;
    const pitch = pitchForKey(event.code, firstPitch);
    if (pitch !== null && held.pressWithKey(event.code, pitch)) onNote?.(pitch);
  }

  function handleBlur(event: FocusEvent<HTMLElement>): void {
    // React also reports focus that moves between elements inside the section.
    if (!event.currentTarget.contains(event.relatedTarget)) held.releaseAll();
  }

  return (
    <section
      ref={sectionRef}
      className="ss-applet"
      aria-label={`Instrument: ${instrument.name}`}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      // No conditions here: a key must always end the note that it started.
      onKeyUp={(event) => held.releaseKey(event.code)}
      onBlur={handleBlur}
    >
      <header className="ss-applet-header">
        <h2 className="ss-applet-title">{instrument.name}</h2>
      </header>
      {showPicker && (
        <div className="ss-applet-picker">
          <InstrumentPicker
            selected={instrument.presetId}
            onSelect={selectPreset}
            allowed={presets}
          />
        </div>
      )}
      {showControls && (
        <div className="ss-applet-controls">
          <InstrumentControls
            controls={instrument.controls}
            onChange={editControls}
            groups={controls}
          />
          <button
            type="button"
            className="ss-button ss-reset-button"
            disabled={!canReset}
            onClick={reset}
          >
            Reset
          </button>
        </div>
      )}
      {showKeyboard && (
        <div className="ss-applet-keyboard">
          <OctaveButtons firstPitch={firstPitch} onMove={moveKeyboard} />
          <Keyboard
            from={firstPitch}
            to={firstPitch + KEYBOARD_SPAN}
            pressed={held.pressed}
            onPress={pressPitch}
            onRelease={held.release}
          />
          <p className="ss-applet-hint">
            Computer keys Z to M and Q to I play notes.
          </p>
        </div>
      )}
    </section>
  );
}
