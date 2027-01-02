// The tools that an agent can use: names, texts and permitted arguments. The server gives
// these to the agent. The page has the code that does the work, in `runTool.ts`; it uses
// only the types of this file, so the library for the checks is not a part of the page.

import { z } from "zod";
import { ARPEGGIOS, CONTROL_LIMITS } from "../instruments/model.ts";
import type { ArpeggioName, NumericControl } from "../instruments/model.ts";
import { CATEGORIES } from "../instruments/catalogue.ts";
import { CHORD_GROUPS } from "../music/chords.ts";
import { SCALE_GROUPS } from "../music/scales.ts";
import type { AudioEnding } from "../player/renderSong.ts";
import { CHORD_MODES } from "../song/chordCommands.ts";
import { SONG_LIMITS } from "../song/model.ts";

/** What an agent must know before it uses the tools. */
export const FILE_INSTRUCTIONS = `Simple Studio is a music program open on the user's computer. \
These tools read and change the song that the user sees, while they see it. Each call that \
changes the song is one step that the user can undo.

Start with get_song. It gives the ids of tracks, instruments, sections and notes that the other \
tools need. Read it again after the user could have changed something.

Time: bars and beats count from 1, as on the screen. Beat 1 is the start of a bar, beat 2.5 is \
half a beat after beat 2. Lengths are in beats (quarter notes). The smallest step is 1/24 beat.

Pitch: a name such as "C4", "F#3" or "Bb2", or a MIDI number (C4 is 60). A drum track has rows \
in place of pitches, counted from 1 at the bottom.

A chord track has one chord for each bar, and each chord has its own rhythm. Its notes come \
from these, so the tools for notes cannot change them.

A section is a group of bars that repeats. All its copies are linked: a change of a note in one \
copy changes all copies.

To change the form of the song, use insert_bars, remove_bars, move_bars and copy_bars. They work \
on all tracks together.

Use export_audio to get the sound of the song as a WAV file. For music that repeats, for example \
in a game, use its ending "loop". measure_audio tells how loud the song and each track are.
Use export_song to get the song itself as a JSON file, and import_song to open such a file.`;

export const INSTRUCTIONS = `${FILE_INSTRUCTIONS}

The user can keep many songs. Use save_song to keep the open song under a name, and open_song to \
get one back. The space for them is small: check_storage tells how much is free.`;

/** What an export can have after the last bar. */
const ENDINGS = ["fade", "loop", "start-and-loop"] as const satisfies readonly AudioEnding[];

const bar = z.number().int().min(1).describe("Bar, from 1");
const beat = z.number().min(1).describe("Beat in the bar, from 1; fractions are permitted");
const length = z.number().positive().describe("Length in beats");
const velocity = z.number().min(0).max(1).describe("Loudness of the note, 0 to 1");
const row = z.number().int().min(1).describe("Row of a drum track, from 1 at the bottom");
const pitch = z
  .union([z.string(), z.number().int().min(0).max(127)])
  .describe('Note name such as "C4", "F#3" or "Bb2", or a MIDI number');
const title = z.string();
const tempo = z.number().min(SONG_LIMITS.tempo.min).max(SONG_LIMITS.tempo.max);
const beatsPerBar = z.union([z.literal(2), z.literal(3), z.literal(4)]);
const bars = z.number().int().min(1).max(SONG_LIMITS.bars.max).describe("Length of the song");

const track = z.string().describe("Id of a track");
const trackLabel = z.string().describe('Name of the track, for example "Melody"');
const instrument = z.string().describe("Id or name of an instrument of the song");
const sound = z.string().describe("Id of a sound from list_sounds");
const section = z.string().describe("Id or name of a section");
const copy = z.string().describe("Id of a copy of a section");
const volume = z.number().min(0).max(1);
const replace = z
  .boolean()
  .optional()
  .describe("Permit the removal of notes that are already in these bars. Default false");

const scale = z
  .strictObject({
    root: z.string().describe('For example "A", "F#" or "Bb"'),
    type: z.enum(SCALE_GROUPS.flatMap(({ scales }) => scales.map(({ id }) => id))),
  })
  .describe("Scale to highlight for the user. It does not change the sound");

const chordType = z.enum(CHORD_GROUPS.flatMap(({ chords }) => chords.map(({ id }) => id)));

const rhythm = z.array(
  z.strictObject({
    beat,
    length: length.optional().describe("Length in beats. Default: until the next hit"),
    velocity: velocity.optional().describe("Loudness, 0 to 1. Default 0.8"),
  }),
);

const chords = z
  .array(
    z.strictObject({
      bar,
      root: pitch
        .nullable()
        .optional()
        .describe('Lowest note, with its octave: "A3". Null removes the chord. Default: as now'),
      type: chordType.optional().describe('Default: "major" with a root, or else as now'),
      rhythm: rhythm
        .optional()
        .describe("All hits of this bar. Default: as now; a new chord has one long hit"),
    }),
  )
  .min(1)
  .describe("One chord for each bar. Other bars stay as they are");

const chordPlay = {
  rhythm: rhythm
    .optional()
    .describe(
      "One rhythm for all bars in `chords` that have none there. Without `chords`, for all chords " +
        "of the track",
    ),
  mode: z
    .enum(CHORD_MODES)
    .optional()
    .describe("Each hit plays all notes together, or the next note of the chord: up or down"),
};

/** Texts for the controls, with their units. */
const CONTROL_TEXTS: Record<NumericControl, string> = {
  attack: "Seconds",
  decay: "Seconds",
  sustain: "Level",
  release: "Seconds",
  brightness: "-1 is dark, 0 is as designed, 1 is bright",
  vibratoDepth: "Semitones",
  vibratoRate: "Hz",
  vibratoDelay: "Seconds",
  arpeggioRate: "Steps in one second",
};

/** Make the check for one control that is a number. */
function control(name: NumericControl) {
  const { min, max } = CONTROL_LIMITS[name];
  return z.number().min(min).max(max).optional().describe(CONTROL_TEXTS[name]);
}

const controls = z
  .strictObject({
    attack: control("attack"),
    decay: control("decay"),
    sustain: control("sustain"),
    release: control("release"),
    brightness: control("brightness"),
    vibratoDepth: control("vibratoDepth"),
    vibratoRate: control("vibratoRate"),
    vibratoDelay: control("vibratoDelay"),
    arpeggio: z.enum(Object.keys(ARPEGGIOS) as ArpeggioName[]).optional(),
    arpeggioRate: control("arpeggioRate"),
  })
  .describe("The controls to change. The others keep their values");

const drum = {
  sound: sound.optional().describe("Id of a sound, for example a drum from list_sounds"),
  instrument: instrument.optional(),
  pitch: pitch.optional().describe("The note that the drum plays. Default: the usual one"),
};

const songSettings = {
  title: title.optional(),
  tempo: tempo.optional().describe("Beats per minute"),
  beats_per_bar: beatsPerBar.optional(),
  bars: bars.optional(),
};

const someBars = {
  from_bar: bar.optional().describe("First bar. Default: the first bar of the song"),
  to_bar: bar.optional().describe("Last bar, included. Default: the last bar of the song"),
};

/** Bars that a tool changes, so there is no default. */
const theseBars = { from_bar: bar.describe("First bar"), to_bar: bar.describe("Last bar, included") };

const discardChanges = z
  .boolean()
  .optional()
  .describe("Open it also if changes are lost. Only if the user wants that. Default false");
const someTracks = z.array(z.string()).min(1).optional();

/** All tools, by name. */
export const TOOLS = {
  get_song: {
    description:
      "Read the song: settings, instruments, tracks, sections, and what the user sees and " +
      "has selected. Use get_notes for the notes.",
    input: z.strictObject({}),
    isReadOnly: true,
  },
  get_notes: {
    description: "Read the notes of a track that start in some bars.",
    input: z.strictObject({ track, ...someBars }),
    isReadOnly: true,
  },
  list_sounds: {
    description:
      "List the built-in sounds. An instrument is one of these sounds with its own controls.",
    input: z.strictObject({
      category: z.enum(CATEGORIES.map(({ id }) => id)).optional(),
      search: z.string().optional().describe('Words to find, for example "soft piano"'),
    }),
    isReadOnly: true,
  },

  new_song: {
    description:
      "Remove everything and start an empty song. The user can undo this. Do it only if the " +
      "user wants a new song. To keep the present song, save or export it first.",
    input: z.strictObject(songSettings),
  },
  change_song: {
    description: "Change the title, tempo, beats in a bar, or length of the song.",
    input: z.strictObject(songSettings),
  },

  list_songs: {
    description: "List the songs that are saved under names, the newest first.",
    input: z.strictObject({}),
    isReadOnly: true,
  },
  save_song: {
    description: "Save the open song under a name. The user sees it in the list of saved songs.",
    input: z.strictObject({
      name: z.string().optional().describe("Default: the present name, if the song was saved before"),
      replace: z.boolean().optional().describe("Permit to write over another saved song. Default false"),
    }),
  },
  open_song: {
    description:
      "Open a saved song in place of the open one. The undo history starts again, so nobody can undo " +
      "this. It refuses if the open song has changes that are not saved.",
    input: z.strictObject({
      name: z.string().describe("Name from list_songs"),
      discard_changes: discardChanges,
    }),
  },
  delete_song: {
    description:
      "Delete a saved song. Nobody can undo this. Do it only if the user asked you to delete this " +
      "song. If it is the open song, it stays open, but it is not saved then.",
    input: z.strictObject({ name: z.string().describe("The exact name from list_songs") }),
    isDestructive: true,
  },
  check_storage: {
    description:
      "Tell how much space the browser has for saved songs, in kB, and the size of each saved song. " +
      "The limit is about right, but not exact. The automatic save of the open song uses the same space.",
    input: z.strictObject({}),
    isReadOnly: true,
  },

  insert_bars: {
    description:
      "Add empty bars on all tracks. The present bar `bar` and the ones after it go later. " +
      "A copy of a section that this cuts becomes free notes.",
    input: z.strictObject({
      bar: bar.describe("Place of the first new bar. The length of the song plus 1 is the end"),
      count: z.number().int().min(1).max(SONG_LIMITS.bars.max).optional().describe("Default 1"),
    }),
  },
  remove_bars: {
    description:
      "Take bars out of the song, with all that is in them on all tracks. The bars after them go " +
      "earlier. A copy of a section that this cuts becomes free notes.",
    input: z.strictObject(theseBars),
  },
  move_bars: {
    description:
      "Move bars to another place, on all tracks. The other bars close the gap. A copy of a " +
      "section that this cuts becomes free notes.",
    input: z.strictObject({
      ...theseBars,
      new_bar: bar.describe("Number of the first of these bars after the move"),
    }),
  },
  copy_bars: {
    description:
      "Copy bars to another place, on all tracks. Copied sections are linked copies. The bars from " +
      "`new_bar` on go later, or with `replace` the copy goes over them.",
    input: z.strictObject({
      ...theseBars,
      new_bar: bar.describe("Place of the first copied bar. The length of the song plus 1 is the end"),
      replace: z.boolean().optional().describe("Replace the bars that are there. Default false"),
    }),
  },

  add_instrument: {
    description: "Add an instrument to the song. It has no track yet: see add_track.",
    input: z.strictObject({
      sound,
      name: z.string().optional(),
      controls: controls.optional(),
    }),
  },
  change_instrument: {
    description:
      "Change the sound, name or controls of an instrument. Another sound also sets all " +
      "controls to the values of that sound, before the changes in `controls`.",
    input: z.strictObject({
      instrument,
      sound: sound.optional(),
      name: z.string().optional(),
      controls: controls.optional(),
    }),
  },
  remove_instrument: {
    description: "Remove an instrument that no track uses.",
    input: z.strictObject({ instrument }),
  },

  add_track: {
    description:
      "Add a track below the others. Give an instrument of the song, or a sound to make a new " +
      `instrument. A song has at most ${SONG_LIMITS.tracks.max} tracks.`,
    input: z.strictObject({
      instrument: instrument.optional(),
      sound: sound.optional(),
      name: trackLabel.optional(),
      volume: volume.optional().describe("Default 0.8"),
      scale: scale.optional(),
    }),
  },
  add_chord_track: {
    description:
      "Add a chord track below the others: it plays one chord for each bar. " +
      "Give an instrument of the song, or a sound to make a new instrument.",
    input: z.strictObject({
      instrument: instrument.optional(),
      sound: sound.optional(),
      name: trackLabel.optional(),
      volume: volume.optional().describe("Default 0.8"),
      chords: chords.optional(),
      ...chordPlay,
    }),
  },
  change_chords: {
    description:
      "Change the chords of some bars of a chord track, their rhythm, or how the track plays them. " +
      "A chord in a section changes in all copies.",
    input: z.strictObject({ track, chords: chords.optional(), ...chordPlay }),
  },
  turn_into_note_track: {
    description:
      "Turn a chord track into a usual track with the same notes, to change them one by one. " +
      "Only undo makes it a chord track again.",
    input: z.strictObject({ track }),
  },
  add_drum_track: {
    description:
      "Add a drum track: one row for each drum. Without `drums` it has a kick, a snare, a " +
      "closed hat and an open hat.",
    input: z.strictObject({
      drums: z
        .array(z.strictObject(drum))
        .min(SONG_LIMITS.drumRows.min)
        .max(SONG_LIMITS.drumRows.max)
        .optional()
        .describe("From the bottom row up. Each has a sound or an instrument"),
      name: trackLabel.optional(),
      volume: volume.optional().describe("Default 0.8"),
    }),
  },
  change_track: {
    description: "Change the name, instrument, mix, scale, overlays or place of a track.",
    input: z.strictObject({
      track,
      name: trackLabel.optional().describe("New name; empty to use the name of the instrument"),
      instrument: instrument.optional().describe("Not for a drum track"),
      volume: volume.optional(),
      muted: z.boolean().optional(),
      solo: z.boolean().optional(),
      scale: scale.nullable().optional().describe("Scale to highlight; null for none"),
      overlays: z
        .array(z.string())
        .optional()
        .describe(
          "Ids of the note and chord tracks to show the user behind the notes of this note track. " +
            "They replace the present ones",
        ),
      position: z.number().int().min(1).optional().describe("New place, from 1 at the top"),
    }),
  },
  duplicate_track: {
    description: "Add a copy of a track below it. The copy has its own notes and sections.",
    input: z.strictObject({ track }),
  },
  remove_track: {
    description: "Remove a track with all its notes.",
    input: z.strictObject({ track }),
  },
  add_drum: {
    description: "Add a row at the top of a drum track. Give a sound or an instrument.",
    input: z.strictObject({ track, ...drum }),
  },
  change_drum: {
    description: "Change the sound, instrument or pitch of a row of a drum track.",
    input: z.strictObject({ track, row, ...drum }),
  },
  remove_drum: {
    description: "Remove a row of a drum track, with its notes. The rows above it move down.",
    input: z.strictObject({ track, row }),
  },

  add_notes: {
    description:
      "Add notes to a track. Give many notes in one call. Gives the ids of the new notes.",
    input: z.strictObject({
      track,
      notes: z
        .array(
          z.strictObject({
            bar,
            beat: beat.optional().describe("Beat in the bar, from 1. Default 1"),
            length: length.optional().describe("Length in beats. Default 1"),
            pitch: pitch.optional().describe("Necessary, except on a drum track"),
            row: row.optional().describe("Only on a drum track: the row, from 1 at the bottom"),
            chord: chordType
              .optional()
              .describe("Add this chord, with `pitch` as its root"),
            velocity: velocity.optional().describe("Loudness, 0 to 1. Default 0.8"),
          }),
        )
        .min(1),
    }),
  },
  change_notes: {
    description:
      "Change notes of any track. Values that are not given stay. A note in a section " +
      "changes in all copies.",
    input: z.strictObject({
      notes: z
        .array(
          z.strictObject({
            id: z.string().describe("Id from get_notes"),
            bar: bar.optional(),
            beat: beat.optional(),
            length: length.optional(),
            pitch: pitch.optional(),
            row: row.optional(),
            velocity: velocity.optional(),
          }),
        )
        .min(1),
    }),
  },
  remove_notes: {
    description:
      "Remove notes: give their ids, or a track with bars. A note in a section goes away in " +
      "all copies.",
    input: z.strictObject({
      ids: z.array(z.string()).optional(),
      track: track.optional(),
      from_bar: bar.optional(),
      to_bar: bar.optional().describe("Last bar, included"),
    }),
  },

  create_section: {
    description: "Make a section from the notes in some bars of some tracks.",
    input: z.strictObject({
      tracks: z.array(z.string()).min(1).describe("Ids of tracks"),
      from_bar: bar,
      to_bar: bar.describe("Last bar, included"),
      name: z.string().optional(),
    }),
  },
  place_section: {
    description: "Add a linked copy of a section.",
    input: z.strictObject({ section, bar, replace }),
  },
  move_section: {
    description: "Move one copy of a section to another bar.",
    input: z.strictObject({ copy, bar, replace }),
  },
  remove_section: {
    description: "Remove one copy of a section. The last copy takes the section with it.",
    input: z.strictObject({
      copy,
      keep_notes: z.boolean().optional().describe("Keep its notes as usual notes. Default false"),
    }),
  },
  rename_section: {
    description: "Give a section another name.",
    input: z.strictObject({ section, name: z.string() }),
  },
  make_section_independent: {
    description: "Make a new section of one copy, so that its notes can be different.",
    input: z.strictObject({ copy }),
  },

  undo: { description: "Take the last change of the song back.", input: z.strictObject({}) },
  redo: { description: "Do the last undone change again.", input: z.strictObject({}) },
  show: {
    description: "Show some bars to the user, or select a track for them. No change of the song.",
    input: z.strictObject({ track: track.optional(), ...someBars }),
  },
  play: {
    description:
      "Play the song for the user. The browser can stay silent until the user has clicked on " +
      "the page one time.",
    input: z.strictObject({ from_bar: bar.optional().describe("Default: the start marker") }),
  },
  stop: { description: "Stop the playback.", input: z.strictObject({}) },
  export_audio: {
    description:
      "Make a WAV file (44.1 kHz, mono) of the song or of some bars. Muted tracks are silent. " +
      "Gives the path of the file, its duration and its level.",
    input: z.strictObject({
      ...someBars,
      tracks: someTracks.describe(
        "Ids of the only tracks to hear, also if they are muted. The song does not change. For files " +
          'of single tracks with one length, use the ending "loop". Default: the song as it plays',
      ),
      ending: z
        .enum(ENDINGS)
        .optional()
        .describe(
          '"fade": the last notes fade out. "loop": the file is exactly as long as the bars and ' +
            'repeats without a gap. "start-and-loop": also a second file of the same length, ' +
            '`start`, to play once before the loop. Default "fade"',
        ),
      include_audio: z
        .boolean()
        .optional()
        .describe(
          "Also give the sound in the answer, for at most 60 seconds in total. Use it only if you can " +
            "hear audio, because it is large. Default false",
        ),
    }),
    isReadOnly: true,
  },
  export_song: {
    description:
      "Write the open song to a JSON file, in Simple Studio format. The user can " +
      "open it there again. Gives the path of the file. Only the newest 20 song files stay, so copy " +
      "a file that must stay.",
    input: z.strictObject({
      include_json: z
        .boolean()
        .optional()
        .describe(
          "Also give the JSON as a second text in the answer. Use it if you cannot open the path. " +
            "It is large: about 100 characters for each note. Default false",
        ),
    }),
    isReadOnly: true,
  },
  import_song: {
    description:
      "Open a song from JSON, for example from export_song, in place of the open one. Give `file` or " +
      "`json`. The undo history starts again, so nobody can undo this. It refuses if the open song has " +
      "changes that are not saved. The new song has no saved name: save or export it to keep it.",
    input: z.strictObject({
      file: z
        .string()
        .optional()
        .describe("Full path of a .json file on the computer of the server, for example from export_song"),
      json: z.string().optional().describe("The text of the file, if the server cannot open its path"),
      discard_changes: discardChanges,
    }),
  },
  measure_audio: {
    description:
      "Measure how loud the sound is, without a file: the highest level (peak, 0 to 1) and the mean " +
      "level (RMS, in dB below the full level; null for silence). It gives the sum of the tracks as " +
      "the song plays, and each track alone at its volume, also if it is muted.",
    input: z.strictObject({
      ...someBars,
      tracks: someTracks.describe("Ids of the only tracks to measure. Default: all"),
      every_bars: z.number().int().min(1).optional().describe("Also measure each group of so many bars"),
    }),
    isReadOnly: true,
  },
} satisfies Record<string, Tool>;

/** One tool. */
interface Tool {
  description: string;
  input: z.ZodType;
  /** It does not change the song. */
  isReadOnly?: true;
  /** Its purpose is to remove something that nobody can get back. */
  isDestructive?: true;
}

/** The name of a tool. */
export type ToolName = keyof typeof TOOLS;

/** The arguments of a tool, after the check. */
export type ToolArgs<Name extends ToolName> = z.infer<(typeof TOOLS)[Name]["input"]>;
