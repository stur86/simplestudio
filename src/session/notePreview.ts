// The short note that tells the user how a pitch sounds.

import type { Engine } from "../engine/engine.ts";
import { resolvePatch } from "../instruments/instrument.ts";
import type { Song, Track } from "../song/model.ts";
import { soundOfNote } from "../song/query.ts";

const PREVIEW_VELOCITY = 0.8;

/** Time until the release, in seconds. */
const PREVIEW_LENGTH = 0.25;

/** Play one short note now, as it sounds on a track. */
export function playPreview(engine: Engine, song: Song, track: Track, pitch: number): void {
  // This can be the first sound on the page, and the browser wants a permission.
  engine.resume().catch(console.error);
  const sound = soundOfNote(song, track, pitch);
  const note = { pitch: sound.pitch, velocity: PREVIEW_VELOCITY };
  const start = engine.now();
  engine.play(resolvePatch(sound.instrument), note, start).release(start + PREVIEW_LENGTH);
}
