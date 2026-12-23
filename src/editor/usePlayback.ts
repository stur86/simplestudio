// What the editor does with sound: start, stop, loop, and single notes.

import { useCallback, useEffect, useState } from "react";
import { useEngine } from "../applets/EngineContext.tsx";
import { resolvePatch } from "../instruments/instrument.ts";
import type { Player } from "../player/player.ts";
import type { Song } from "../song/model.ts";
import { barTicks, instrumentOf } from "../song/query.ts";
import type { SongStore } from "../song/store.ts";
import type { BarRange } from "./geometry.ts";

const PREVIEW_VELOCITY = 0.8;

/** Length of a preview note in seconds. */
const PREVIEW_LENGTH = 0.25;

/** The playback controls of the editor. */
export interface Playback {
  isLooping: boolean;
  setIsLooping: (isLooping: boolean) => void;
  /** Tick at which playback starts: the first visible bar. */
  startTick: number;
  togglePlay: () => void;
}

/** Connect the player to the visible bars. It stops when the editor goes away. */
export function usePlayback(player: Player, song: Song, range: BarRange): Playback {
  const [isLooping, setIsLooping] = useState(false);
  const from = range.from * barTicks(song);
  const to = range.to * barTicks(song);

  useEffect(() => {
    player.setLoop(isLooping ? { from, to } : null);
  }, [player, isLooping, from, to]);

  // The page owns the player, so another editor can use it after this one.
  useEffect(
    () => () => {
      player.setLoop(null);
      player.stop();
    },
    [player],
  );

  /** Start the playback, or stop it. */
  function togglePlay(): void {
    if (player.isPlaying()) player.stop();
    else player.play(from);
  }

  return { isLooping, setIsLooping, startTick: from, togglePlay };
}

/**
 * Make the function that plays one short note with the instrument of a track. It is
 * silent during playback, where the note would confuse. It keeps its identity while
 * the song changes.
 */
export function useNotePreview(
  store: SongStore,
  player: Player,
  trackId: string | null,
): (pitch: number) => void {
  const engine = useEngine();
  return useCallback(
    (pitch) => {
      const song = store.getSong();
      const track = song.tracks.find(({ id }) => id === trackId);
      if (!track || player.isPlaying()) return;
      // This can be the first sound on the page, and the browser wants a permission.
      engine.resume().catch(console.error);
      const note = { pitch, velocity: PREVIEW_VELOCITY };
      const start = engine.now();
      engine.play(resolvePatch(instrumentOf(song, track)), note, start).release(start + PREVIEW_LENGTH);
    },
    [store, player, engine, trackId],
  );
}
