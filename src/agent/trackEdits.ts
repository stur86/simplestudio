// Changes of the tracks and of the rows of drum tracks, for an agent.

import { trackName } from "../editor/labels.ts";
import { parseNoteName } from "../music/notes.ts";
import type { SongCommand } from "../song/commands.ts";
import type { DrumRow, DrumTrack, Song, TrackScale } from "../song/model.ts";
import { FIRST_DRUMS, newInstrument, rowsWithSounds } from "../song/newInstruments.ts";
import { getPreset } from "../instruments/catalogue.ts";
import type { Instrument } from "../instruments/model.ts";
import type { Edit } from "./edit.ts";
import { findInstrument, findTrack, shortId } from "./ids.ts";
import { pitchOf, rowIndex } from "./pitches.ts";
import { ToolError } from "./toolError.ts";
import type { ToolArgs } from "./tools.ts";

/** What an agent can tell about one drum. */
type DrumArgs = Pick<ToolArgs<"add_drum">, "sound" | "instrument" | "pitch">;

/** Add a track with an instrument of the song, or with a new one. */
export function addTrack(song: Song, args: ToolArgs<"add_track">, newId: () => string): Edit {
  const { name, volume, scale } = args;
  const { instrument, commands } = instrumentFor(song, args, newId);
  const trackId = newId();
  commands.push({ type: "addTrack", trackId, instrumentId: instrument.id });
  if (name !== undefined) commands.push({ type: "renameTrack", trackId, name });
  if (volume !== undefined) commands.push({ type: "setMix", trackId, volume });
  if (scale) commands.push({ type: "setScale", trackId, scale: scaleOf(scale) });
  return {
    commands,
    answer: () => ({ track: shortId(trackId), instrument: shortId(instrument.id) }),
    text: `added a track with ${instrument.name}`,
  };
}

/** Find the instrument that an agent wants for a track. The commands add it if it is new. */
export function instrumentFor(
  song: Song,
  args: { sound?: string; instrument?: string },
  newId: () => string,
): { instrument: Instrument; commands: SongCommand[] } {
  checkOneSource(args);
  if (args.sound === undefined) {
    return { instrument: findInstrument(song, args.instrument!), commands: [] };
  }
  const instrument = newInstrument(song, newId(), args.sound);
  return { instrument, commands: [{ type: "addInstrument", instrument }] };
}

/** Add a drum track. */
export function addDrumTrack(
  song: Song,
  args: ToolArgs<"add_drum_track">,
  newId: () => string,
): Edit {
  const drums = args.drums ?? FIRST_DRUMS.map((sound): DrumArgs => ({ sound }));
  const { rows, commands } = rowsOf(song, drums, newId);
  const trackId = newId();
  commands.push({ type: "addDrumTrack", trackId, rows });
  if (args.name !== undefined) commands.push({ type: "renameTrack", trackId, name: args.name });
  if (args.volume !== undefined) commands.push({ type: "setMix", trackId, volume: args.volume });
  return {
    commands,
    answer: (changed) => ({
      track: shortId(trackId),
      rows: rows.map(({ instrumentId }, index) => ({
        row: index + 1,
        instrument: findInstrument(changed, instrumentId).name,
      })),
    }),
    text: "added a drum track",
  };
}

/** Change the name, instrument, mix, scale, overlays or place of a track. */
export function changeTrack(song: Song, args: ToolArgs<"change_track">): Edit {
  const { name, instrument, volume, muted, solo, scale, overlays, position } = args;
  const track = findTrack(song, args.track);
  const trackId = track.id;
  const commands: SongCommand[] = [];
  if (name !== undefined) commands.push({ type: "renameTrack", trackId, name });
  if (instrument !== undefined) {
    const { id: instrumentId } = findInstrument(song, instrument);
    commands.push({ type: "setTrackInstrument", trackId, instrumentId });
  }
  if (volume !== undefined || muted !== undefined || solo !== undefined) {
    commands.push({ type: "setMix", trackId, volume, muted, solo });
  }
  if (scale !== undefined) {
    commands.push({ type: "setScale", trackId, scale: scale && scaleOf(scale) });
  }
  if (overlays !== undefined) {
    const overlayIds = overlays.map((id) => findTrack(song, id).id);
    commands.push({ type: "setOverlays", trackId, overlayIds });
  }
  if (position !== undefined) commands.push({ type: "moveTrack", trackId, toIndex: position - 1 });
  if (commands.length === 0) throw new ToolError("Give at least one value to change.");
  return { commands, answer: () => ({}), text: `changed the track ${trackName(song, track)}` };
}

/** Add a copy of a track. */
export function duplicateTrack(
  song: Song,
  args: ToolArgs<"duplicate_track">,
  newId: () => string,
): Edit {
  const track = findTrack(song, args.track);
  const newTrackId = newId();
  return {
    commands: [{ type: "duplicateTrack", trackId: track.id, newTrackId }],
    answer: () => ({ track: shortId(newTrackId) }),
    text: `duplicated the track ${trackName(song, track)}`,
  };
}

/** Remove a track. */
export function removeTrack(song: Song, args: ToolArgs<"remove_track">): Edit {
  const track = findTrack(song, args.track);
  return {
    commands: [{ type: "removeTrack", trackId: track.id }],
    answer: () => ({}),
    text: `removed the track ${trackName(song, track)}`,
  };
}

/** Add a row to a drum track. */
export function addDrum(song: Song, args: ToolArgs<"add_drum">, newId: () => string): Edit {
  const track = findDrumTrack(song, args.track);
  const { rows, commands } = rowsOf(song, [args], newId);
  commands.push(...rows.map((row) => ({ type: "addDrumRow", trackId: track.id, row }) as const));
  return { commands, answer: () => ({ row: track.rows.length + 1 }), text: "added a drum" };
}

/** Change a row of a drum track. */
export function changeDrum(song: Song, args: ToolArgs<"change_drum">, newId: () => string): Edit {
  const track = findDrumTrack(song, args.track);
  const row = rowIndex(track, args.row);
  const { sound, instrument, pitch } = args;
  const change = { type: "setDrumRow", trackId: track.id, row } as const;
  if (sound === undefined && instrument === undefined) {
    if (pitch === undefined) throw new ToolError("Give a sound, an instrument or a pitch.");
    const commands = [{ ...change, pitch: pitchOf(pitch) }];
    return { commands, answer: () => ({}), text: "changed a drum" };
  }
  const { rows, commands } = rowsOf(song, [args], newId);
  commands.push(...rows.map((drum) => ({ ...change, ...drum })));
  return { commands, answer: () => ({}), text: "changed a drum" };
}

/** Remove a row of a drum track. */
export function removeDrum(song: Song, args: ToolArgs<"remove_drum">): Edit {
  const track = findDrumTrack(song, args.track);
  const row = rowIndex(track, args.row);
  return {
    commands: [{ type: "removeDrumRow", trackId: track.id, row }],
    answer: () => ({}),
    text: "removed a drum",
  };
}

/** Make rows for drums. The commands add the instruments that the song does not have. */
function rowsOf(
  song: Song,
  drums: readonly DrumArgs[],
  newId: () => string,
): { rows: DrumRow[]; commands: SongCommand[] } {
  drums.forEach(checkOneSource);
  const sounds = drums.flatMap(({ sound }) => sound ?? []);
  const { rows: newRows, commands } = rowsWithSounds(song, sounds, newId);
  // `newRows` has the drums with a sound, in the same order.
  const rows = drums.map((drum) => {
    const row = drum.sound === undefined ? rowWith(song, drum.instrument!) : newRows.shift()!;
    return drum.pitch === undefined ? row : { ...row, pitch: pitchOf(drum.pitch) };
  });
  return { rows, commands };
}

/** Make a row with an instrument of the song, and the usual pitch of its sound. */
function rowWith(song: Song, idOrName: string): DrumRow {
  const { id, presetId } = findInstrument(song, idOrName);
  return { instrumentId: id, pitch: getPreset(presetId).auditionPitch };
}

/** Make sure that there is a sound or an instrument, but not both. */
function checkOneSource({ sound, instrument }: { sound?: string; instrument?: string }): void {
  if ((sound === undefined) === (instrument === undefined)) {
    throw new ToolError("Give a sound or an instrument, and not both.");
  }
}

/** Find a drum track by its id. */
function findDrumTrack(song: Song, id: string): DrumTrack {
  const track = findTrack(song, id);
  if (!track.rows) throw new ToolError("This track is not a drum track.");
  return track;
}

/** Read a scale. */
function scaleOf({ root, type }: { root: string; type: string }): TrackScale {
  const step = parseNoteName(root);
  if (step === null) throw new ToolError(`"${root}" is not a root. Use for example "A" or "F#".`);
  return { root: step, type };
}
