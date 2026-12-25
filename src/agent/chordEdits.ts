// Changes of chord tracks, for an agent.

import { trackName } from "../editor/labels.ts";
import type { SongCommand } from "../song/commands.ts";
import { TICKS_PER_BEAT } from "../song/model.ts";
import type { ChordHit, ChordTrack, Song } from "../song/model.ts";
import { barTicks, chordsOfTrack } from "../song/query.ts";
import type { Edit } from "./edit.ts";
import { findTrack, shortId } from "./ids.ts";
import { pitchOf } from "./pitches.ts";
import { tickAt, ticksOf } from "./positions.ts";
import { ToolError } from "./toolError.ts";
import type { ToolArgs } from "./tools.ts";
import { instrumentFor } from "./trackEdits.ts";

/** Loudness of a new hit, as for a note that the user draws. */
const DEFAULT_VELOCITY = 0.8;

/** What an agent can tell about the music of a chord track. */
type ChordArgs = Pick<ToolArgs<"change_chords">, "chords" | "rhythm" | "mode">;

/** Add a chord track, with its chords if the agent gives them. */
export function addChordTrack(
  song: Song,
  args: ToolArgs<"add_chord_track">,
  newId: () => string,
): Edit {
  const { name, volume } = args;
  const { instrument, commands } = instrumentFor(song, args, newId);
  const trackId = newId();
  commands.push({ type: "addChordTrack", trackId, instrumentId: instrument.id });
  if (name !== undefined) commands.push({ type: "renameTrack", trackId, name });
  if (volume !== undefined) commands.push({ type: "setMix", trackId, volume });
  commands.push(...chordCommands(song, trackId, args));
  return {
    commands,
    answer: () => ({ track: shortId(trackId), instrument: shortId(instrument.id) }),
    text: `added a chord track with ${instrument.name}`,
  };
}

/** Change the chords, the rhythm or the mode of a chord track. */
export function changeChords(song: Song, args: ToolArgs<"change_chords">): Edit {
  const track = findChordTrack(song, args.track);
  const commands = chordCommands(song, track.id, args);
  if (commands.length === 0) throw new ToolError("Give chords, a rhythm or a mode.");
  return { commands, answer: () => ({}), text: `changed the chords of ${trackName(song, track)}` };
}

/** Turn a chord track into a usual track. */
export function turnIntoNoteTrack(song: Song, args: ToolArgs<"turn_into_note_track">): Edit {
  const track = findChordTrack(song, args.track);
  return {
    commands: [{ type: "convertChordTrack", trackId: track.id }],
    answer: () => ({}),
    text: `turned ${trackName(song, track)} into a note track`,
  };
}

/** Make the commands for the music of a chord track. */
function chordCommands(
  song: Song,
  trackId: string,
  { chords, rhythm, mode }: ChordArgs,
): SongCommand[] {
  const hits = rhythm && hitsOf(song, rhythm);
  const present = chordsOfTrack(song, trackId);
  const commands: SongCommand[] = [];
  for (const { bar, root, type, rhythm: ownRhythm } of chords ?? []) {
    // This also refuses a bar that is not in the song.
    const at = tickAt(song, bar, 1) / barTicks(song);
    if (root === null) {
      commands.push({ type: "setChord", trackId, bar: at, chord: null });
      continue;
    }
    const now = present.find((chord) => chord.bar === at);
    const pitch = root === undefined ? now?.pitch : pitchOf(root);
    if (pitch === undefined) throw new ToolError(`Bar ${bar} has no chord. Give a root.`);
    const kind = type ?? (root === undefined ? now?.type : undefined) ?? "major";
    const own = ownRhythm ? hitsOf(song, ownRhythm) : hits;
    const chord = { pitch, type: kind, ...(own && { rhythm: own }) };
    commands.push({ type: "setChord", trackId, bar: at, chord });
  }
  if (hits && !chords) {
    if (present.length === 0) throw new ToolError("The track has no chords. Give chords.");
    for (const { bar } of present) commands.push({ type: "setRhythm", trackId, bar, rhythm: hits });
  }
  if (mode) commands.push({ type: "setChordMode", trackId, mode });
  return commands;
}

/** Read the hits of a rhythm. The song cuts each one at the next hit. */
function hitsOf(song: Song, hits: NonNullable<ChordArgs["rhythm"]>): ChordHit[] {
  return hits.map(({ beat, length, velocity = DEFAULT_VELOCITY }) => {
    if (beat >= song.beatsPerBar + 1) throw new ToolError(`A bar has only ${song.beatsPerBar} beats.`);
    const start = Math.round((beat - 1) * TICKS_PER_BEAT);
    const rest = barTicks(song) - start;
    return { start, length: length === undefined ? rest : ticksOf(length), velocity };
  });
}

/** Find a chord track by its id. */
function findChordTrack(song: Song, id: string): ChordTrack {
  const track = findTrack(song, id);
  if (!track.chords) throw new ToolError("This track is not a chord track.");
  return track;
}
