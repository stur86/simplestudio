// The commands that add, change and remove the instruments of a song.

import { parseInstrument, serialiseInstrument } from "../instruments/instrument.ts";
import type { Instrument } from "../instruments/model.ts";
import { checkFilledText, checkNewId, findById, invalidData } from "./checks.ts";
import { SONG_LIMITS, SongError } from "./model.ts";
import type { Song } from "./model.ts";
import { instrumentIdsOf } from "./query.ts";

/** Add an instrument at the end of the list. */
export function addInstrument(song: Song, instrument: Instrument): Song {
  checkNewId(song.instruments, instrument.id, "instrument");
  const { max } = SONG_LIMITS.instruments;
  if (song.instruments.length >= max) {
    throw invalidData(`A song can have at most ${max} instruments.`);
  }
  return { ...song, instruments: [...song.instruments, checkedCopy(instrument)] };
}

/** Replace the instrument that has the same id. All tracks that use it change. */
export function updateInstrument(song: Song, instrument: Instrument): Song {
  const current = findById(song.instruments, instrument.id, "instrument");
  const changed = checkedCopy(instrument);
  const instruments = song.instruments.map((other) => (other === current ? changed : other));
  return { ...song, instruments };
}

/** Remove an instrument that no track uses. */
export function removeInstrument(song: Song, instrumentId: string): Song {
  const instrument = findById(song.instruments, instrumentId, "instrument");
  if (song.tracks.some((track) => instrumentIdsOf(track).includes(instrumentId))) {
    throw new SongError("in-use", "A track uses this instrument.");
  }
  return { ...song, instruments: song.instruments.filter((other) => other !== instrument) };
}

/** Check all fields of an instrument, and copy it. */
function checkedCopy(instrument: Instrument): Instrument {
  checkFilledText(instrument.name, "name of the instrument");
  // The text format has the only complete check of an instrument. It also gives a
  // copy, so later changes to the caller's object cannot change the song.
  return parseInstrument(serialiseInstrument(instrument));
}
