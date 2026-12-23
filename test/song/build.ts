// Test helper: short ways to write the commands that build a song.
import { createInstrument } from "../../src/instruments/instrument.ts";
import type { SongCommand } from "../../src/song/commands.ts";

/** The commands that add a track and its own instrument, which has the id of the track. */
export function trackWith(trackId: string, presetId: string): SongCommand[] {
  return [
    { type: "addInstrument", instrument: createInstrument(trackId, presetId) },
    { type: "addTrack", trackId, instrumentId: trackId },
  ];
}
