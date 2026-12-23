// Tracks the notes that the user holds, from pointers and from computer keys.

import { useEffect, useRef, useState } from "react";
import type { NoteHandle } from "../engine/engine.ts";

/** The held notes, and the operations on them. */
export interface HeldNotes {
  /** Pitches that sound now because the user holds them. */
  pressed: ReadonlySet<number>;
  /** Start a pitch and return true. If it is already held, only return false. */
  press: (pitch: number) => boolean;
  /** End a pitch. Does nothing if it is not held. */
  release: (pitch: number) => void;
  /** As `press`, and remember that the computer key `code` holds the pitch. */
  pressWithKey: (code: string, pitch: number) => boolean;
  /** End the pitch that the computer key `code` started. */
  releaseKey: (code: string) => void;
  /** End all held notes. */
  releaseAll: () => void;
}

/**
 * Keep the notes that the user holds. All of them end when the window loses
 * focus and on unmount, because their release events can then be lost.
 *
 * @param startNote - Starts the sound of a pitch and returns its handle.
 */
export function useHeldNotes(startNote: (pitch: number) => NoteHandle): HeldNotes {
  // Refs hold the truth, because two events can come before the next render.
  // The state is only a copy for display.
  const handles = useRef(new Map<number, NoteHandle>());
  const pitchByKey = useRef(new Map<string, number>());
  const [pressed, setPressed] = useState<ReadonlySet<number>>(new Set());

  /** Copy the held pitches to the display. */
  function updatePressed(): void {
    setPressed(new Set(handles.current.keys()));
  }

  function press(pitch: number): boolean {
    if (handles.current.has(pitch)) return false;
    handles.current.set(pitch, startNote(pitch));
    updatePressed();
    return true;
  }

  function release(pitch: number): void {
    const handle = handles.current.get(pitch);
    if (!handle) return;
    handles.current.delete(pitch);
    handle.release();
    updatePressed();
  }

  function pressWithKey(code: string, pitch: number): boolean {
    pitchByKey.current.set(code, pitch);
    return press(pitch);
  }

  function releaseKey(code: string): void {
    const pitch = pitchByKey.current.get(code);
    if (pitch === undefined) return;
    pitchByKey.current.delete(code);
    release(pitch);
  }

  function releaseAll(): void {
    // Forget the keys too: a late keyup must not end a newer note of the same pitch.
    pitchByKey.current.clear();
    for (const pitch of [...handles.current.keys()]) release(pitch);
  }

  useEffect(() => {
    window.addEventListener("blur", releaseAll);
    return () => {
      window.removeEventListener("blur", releaseAll);
      releaseAll();
    };
    // `releaseAll` uses only refs and a state setter, so the first one stays correct.
  }, []);

  return { pressed, press, release, pressWithKey, releaseKey, releaseAll };
}
