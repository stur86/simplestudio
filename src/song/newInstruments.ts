// New instruments for a song, with names that are not in use.

import { getPreset } from "../instruments/catalogue.ts";
import { createInstrument } from "../instruments/instrument.ts";
import type { Instrument } from "../instruments/model.ts";
import type { SongCommand } from "./commands.ts";
import { uniqueName } from "./instrumentNames.ts";
import type { DrumRow, Song } from "./model.ts";

/** The sounds of a new drum track, from the lowest row up. */
export const FIRST_DRUMS: readonly string[] = ["kick", "snare", "closed-hat", "open-hat"];

/**
 * Make an instrument with the sound of a preset.
 *
 * @throws InstrumentError "unknown-preset".
 */
export function newInstrument(song: Song, id: string, presetId: string): Instrument {
  const preset = createInstrument(id, presetId);
  const usedNames = song.instruments.map(({ name }) => name);
  return { ...preset, name: uniqueName(preset.name, usedNames) };
}

/**
 * Make rows with the sounds of presets. They use the instruments of the song that have the
 * sound already; the commands add the missing ones.
 *
 * @throws InstrumentError "unknown-preset".
 */
export function rowsWithSounds(
  song: Song,
  presetIds: readonly string[],
  newId: () => string,
): { rows: DrumRow[]; commands: SongCommand[] } {
  const instruments = [...song.instruments];
  const commands: SongCommand[] = [];
  const rows = presetIds.map((presetId) => {
    const { auditionPitch: pitch } = getPreset(presetId);
    const known = instruments.find((instrument) => instrument.presetId === presetId);
    if (known) return { instrumentId: known.id, pitch };
    const instrument = newInstrument({ ...song, instruments }, newId(), presetId);
    // The next rows can use it too, and must not take its name.
    instruments.push(instrument);
    commands.push({ type: "addInstrument", instrument });
    return { instrumentId: instrument.id, pitch };
  });
  return { rows, commands };
}

/** The sound for the first chord track of a song without instruments. */
const CHORD_SOUND = "electric-piano";

/**
 * Make the commands that add a chord track. It uses the instrument of a note track, or else a
 * new one.
 *
 * @returns Also a pitch that suits the instrument.
 */
export function chordTrackCommands(
  song: Song,
  trackId: string,
  newId: () => string,
): { commands: SongCommand[]; examplePitch: number } {
  const usedId = song.tracks.find(({ instrumentId }) => instrumentId !== undefined)?.instrumentId;
  const used = song.instruments.find(({ id }) => id === usedId);
  const instrument = used ?? newInstrument(song, newId(), CHORD_SOUND);
  const commands: SongCommand[] = used ? [] : [{ type: "addInstrument", instrument }];
  commands.push({ type: "addChordTrack", trackId, instrumentId: instrument.id });
  return { commands, examplePitch: getPreset(instrument.presetId).auditionPitch };
}
