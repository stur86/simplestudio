// On-screen piano keys. It reports presses and makes no sound itself.

import { useEffect, useRef } from "react";
import type { JSX, PointerEvent as ReactPointerEvent } from "react";
import { noteName } from "../music/notes.ts";

/** Properties of `Keyboard`. */
export interface KeyboardProps {
  /** First pitch, included. */
  from: number;
  /** Last pitch, included; not below `from`. */
  to: number;
  /** Pitches to show as pressed. The parent owns this. */
  pressed: ReadonlySet<number>;
  /** Semitones above C, 0..11, of the keys to mark in each octave. Default: none. */
  marked?: ReadonlySet<number>;
  /** The one of them to mark more strongly. */
  root?: number;
  onPress: (pitch: number) => void;
  onRelease: (pitch: number) => void;
}

/** Semitones above C that are black keys. */
const BLACK_KEY_STEPS: ReadonlySet<number> = new Set([1, 3, 6, 8, 10]);

/** List the pitches from `from` to `to`, both included. */
function pitchRange(from: number, to: number): number[] {
  return Array.from({ length: to - from + 1 }, (_, index) => from + index);
}

/** Give the CSS classes of one key. */
function keyClassName(pitch: number, isPressed: boolean, mark: "root" | "in" | null): string {
  const classes = ["ss-key"];
  if (BLACK_KEY_STEPS.has(pitch % 12)) classes.push("is-black");
  if (mark !== null) classes.push(mark === "root" ? "is-marked is-root" : "is-marked");
  if (isPressed) classes.push("is-pressed");
  return classes.join(" ");
}

/**
 * Release the implicit capture of a touch pointer. With capture, all events go
 * to the first key, and a slide to another key is not seen.
 */
function releaseImplicitCapture(target: EventTarget, pointerId: number): void {
  try {
    const element = target as Element;
    if (element.hasPointerCapture(pointerId)) {
      element.releasePointerCapture(pointerId);
    }
  } catch {
    // The DOM has no pointer capture, or the pointer is gone: nothing to release.
  }
}

/** Handlers that a key calls when a pointer goes down on it or moves onto it. */
interface KeyPointerHandlers {
  handleDown: (event: ReactPointerEvent, pitch: number) => void;
  handleOver: (event: ReactPointerEvent, pitch: number) => void;
}

/** Track the pitch that each pointer holds, and report presses and releases. */
function useKeyPointers(
  onPress: (pitch: number) => void,
  onRelease: (pitch: number) => void,
): KeyPointerHandlers {
  const heldPitches = useRef(new Map<number, number>());

  // The window listeners stay for the life of the component, but must call the
  // callback of the last render.
  const latestOnRelease = useRef(onRelease);
  useEffect(() => {
    latestOnRelease.current = onRelease;
  }, [onRelease]);

  /** Release the pitch that this pointer holds, if there is one. */
  function release(pointerId: number): void {
    const pitch = heldPitches.current.get(pointerId);
    if (pitch === undefined) return;
    heldPitches.current.delete(pointerId);
    latestOnRelease.current(pitch);
  }

  /** Make this pointer hold `pitch` in place of the pitch that it held. */
  function hold(pointerId: number, pitch: number): void {
    release(pointerId);
    heldPitches.current.set(pointerId, pitch);
    onPress(pitch);
  }

  useEffect(() => {
    const handleEnd = (event: PointerEvent) => release(event.pointerId);
    // On `window`, because a pointer can go up outside the keys.
    window.addEventListener("pointerup", handleEnd);
    window.addEventListener("pointercancel", handleEnd);
    return () => {
      window.removeEventListener("pointerup", handleEnd);
      window.removeEventListener("pointercancel", handleEnd);
      // No later event can release these pitches, so their notes would not stop.
      for (const pointerId of [...heldPitches.current.keys()]) release(pointerId);
    };
    // `release` uses only refs, so the function of the first render stays correct.
  }, []);

  return {
    handleDown(event, pitch) {
      if (event.button !== 0) return;
      // No preventDefault here: it would stop the focus from moving to the applet.
      releaseImplicitCapture(event.target, event.pointerId);
      hold(event.pointerId, pitch);
    },
    handleOver(event, pitch) {
      const heldPitch = heldPitches.current.get(event.pointerId);
      if (heldPitch === undefined || heldPitch === pitch) return;
      hold(event.pointerId, pitch);
    },
  };
}

/**
 * Show piano keys that report presses. Several pointers (fingers) work at the
 * same time, and each can slide from key to key.
 */
export function Keyboard(props: KeyboardProps): JSX.Element {
  const { from, to, pressed, marked, root, onPress, onRelease } = props;
  const { handleDown, handleOver } = useKeyPointers(onPress, onRelease);

  return (
    <div className="ss-keyboard">
      {pitchRange(from, to).map((pitch) => {
        const name = noteName(pitch);
        const isPressed = pressed.has(pitch);
        const isC = pitch % 12 === 0;
        const mark = !marked?.has(pitch % 12) ? null : pitch % 12 === root ? "root" : "in";
        return (
          <button
            key={pitch}
            type="button"
            className={keyClassName(pitch, isPressed, mark)}
            tabIndex={-1}
            aria-label={name}
            aria-pressed={isPressed}
            onPointerDown={(event) => handleDown(event, pitch)}
            onPointerOver={(event) => handleOver(event, pitch)}
          >
            {isC && <span className="ss-key-name">{name}</span>}
          </button>
        );
      })}
    </div>
  );
}
