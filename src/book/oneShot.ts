// Plays short examples one at a time, for lists in which each entry has its own button.

import { useState } from "react";
import type { Song } from "../song/model.ts";
import { useIsPlaying } from "./AppletFrame.tsx";
import type { Demo } from "./book.ts";
import { createExample } from "./createExample.ts";
import { voicing } from "./harmony.ts";
import type { KeyChord } from "./harmony.ts";
import type { ShortNote } from "./writing.ts";

/** Plays one of several short songs. */
export interface OneShot {
  /** The id of the song that plays; null if none does. */
  playingId: string | null;
  play: (id: string, song: Song) => void;
  /** Play a song, or stop it if it plays already. */
  toggle: (id: string, song: Song) => void;
}

/** Use an example player for many short songs. Each plays one time. */
export function useOneShot({ store, player }: Demo): OneShot {
  const isPlaying = useIsPlaying(player);
  const [lastId, setLastId] = useState<string | null>(null);

  function play(id: string, song: Song): void {
    player.stop();
    player.setLoop(null);
    store.replaceSong(song);
    setLastId(id);
    player.play();
  }

  return {
    playingId: isPlaying ? lastId : null,
    play,
    toggle(id, song) {
      if (isPlaying && lastId === id) player.stop();
      else play(id, song);
    },
  };
}

/** An empty song, for a player that has nothing to play yet. */
export function createSilence(): Song {
  return createExample({ bars: 1 });
}

/** The lowest root of the examples: A3. */
const LOWEST_ROOT = 57;

/** Give the pitch of a root for the examples, from A3 up. */
export function rootPitch(root: number): number {
  return LOWEST_ROOT + ((root - LOWEST_ROOT + 60) % 12);
}

/** Make a song that plays a scale up and down. */
export function createScaleSong(root: number, steps: readonly number[]): Song {
  const up = [...steps, 12];
  const pitches = [...up, ...steps.toReversed()];
  return createExample({
    bars: Math.ceil((pitches.length + 2) / 8),
    tempo: 110,
    melody: pitches.map((step, index): ShortNote => [
      index / 2,
      index === pitches.length - 1 ? 1.5 : 0.5,
      rootPitch(root) + step,
    ]),
    presets: { melody: "electric-piano" },
  });
}

/** Make a song that plays the notes of a chord one by one, and then together. */
export function createChordSong(root: number, steps: readonly number[]): Song {
  const pitches = steps.map((step) => rootPitch(root) + step);
  return createExample({
    bars: 1,
    tempo: 110,
    melody: [
      ...pitches.map((pitch, index): ShortNote => [index / 4, 0.25, pitch]),
      ...pitches.map((pitch): ShortNote => [1.25, 2.5, pitch]),
    ],
    presets: { melody: "electric-piano" },
  });
}

/** Make a song that plays one chord as the accompaniment would. */
export function createVoicedChordSong(chord: KeyChord): Song {
  return createExample({
    bars: 1,
    chords: voicing(chord).map((pitch): ShortNote => [0, 3, pitch]),
  });
}
