// Runs the tools of an agent on the open song. The user sees each change at once, and can
// undo it.

import { InstrumentError } from "../instruments/model.ts";
import type { Session } from "../session/session.ts";
import { serialiseSong } from "../song/file.ts";
import type { SongLibrary } from "../song/library.ts";
import { SongError } from "../song/model.ts";
import type { Song } from "../song/model.ts";
import type { RenderAudio } from "../studio/ExportDialog.tsx";
import { copyBars, insertBars, moveBars, removeBars } from "./barEdits.ts";
import { exportAudio, measureAudio } from "./audioTools.ts";
import { addChordTrack, changeChords, turnIntoNoteTrack } from "./chordEdits.ts";
import { describeNotes, describeSong, describeSounds } from "./describe.ts";
import type { Edit } from "./edit.ts";
import { findTrack } from "./ids.ts";
import { checkStorage, deleteSong, importSong, listSongs, openSong, saveSong } from "./libraryTools.ts";
import { addNotes, changeNotes, removeNotes } from "./noteEdits.ts";
import { barRange, tickAt } from "./positions.ts";
import {
  createSection,
  makeSectionIndependent,
  moveSection,
  placeSection,
  removeSection,
  renameSection,
} from "./sectionEdits.ts";
import {
  addInstrument,
  changeInstrument,
  changeSong,
  newSong,
  removeInstrument,
} from "./songEdits.ts";
import { ToolError } from "./toolError.ts";
import type { ToolArgs, ToolName } from "./tools.ts";
import {
  addDrum,
  addDrumTrack,
  addTrack,
  changeDrum,
  changeTrack,
  duplicateTrack,
  removeDrum,
  removeTrack,
} from "./trackEdits.ts";

/** What a tool gives back. */
export interface ToolResult {
  /** The answer for the agent, as data for JSON. */
  value: object;
  /** Sound files: the main one, then the start of a loop if there is one. The server puts them on the disk. */
  audio?: Blob[];
}

/** Runs one tool. The arguments must be correct for `TOOLS`. Raises an error with a text for the agent. */
export type RunTool = (name: ToolName, args: unknown) => Promise<ToolResult>;

/** A function that makes a change; the last argument makes new ids. */
type MakeEdit<Name extends ToolName> = (
  song: Song,
  args: ToolArgs<Name>,
  newId: () => string,
) => Edit;

/** The tools that change the song, in one table. */
const EDITS = {
  new_song: newSong,
  change_song: changeSong,
  insert_bars: insertBars,
  remove_bars: removeBars,
  move_bars: moveBars,
  copy_bars: copyBars,
  add_instrument: addInstrument,
  change_instrument: changeInstrument,
  remove_instrument: removeInstrument,
  add_track: addTrack,
  add_chord_track: addChordTrack,
  change_chords: changeChords,
  turn_into_note_track: turnIntoNoteTrack,
  add_drum_track: addDrumTrack,
  change_track: changeTrack,
  duplicate_track: duplicateTrack,
  remove_track: removeTrack,
  add_drum: addDrum,
  change_drum: changeDrum,
  remove_drum: removeDrum,
  add_notes: addNotes,
  change_notes: changeNotes,
  remove_notes: removeNotes,
  create_section: createSection,
  place_section: placeSection,
  move_section: moveSection,
  remove_section: removeSection,
  rename_section: renameSection,
  make_section_independent: makeSectionIndependent,
} satisfies { [Name in ToolName]?: MakeEdit<Name> };

type EditName = keyof typeof EDITS;

/** The tools that do not change the song by commands. */
type OtherTools = {
  [Name in Exclude<ToolName, EditName>]: (args: ToolArgs<Name>) => ToolResult | Promise<ToolResult>;
};

/** Make the function that runs tools on one session. */
export function createToolRunner(session: Session, renderAudio: RenderAudio, library: SongLibrary | null): RunTool {
  function browserLibrary(): SongLibrary {
    if (!library) throw new ToolError("This tool needs the browser song library.");
    return library;
  }

  const { getSong, getState } = session;

  /** Do a change as one undo step, and tell the user. */
  function edit({ commands, answer, text }: Edit): ToolResult {
    // The new key keeps the change apart from the quick changes of a control.
    if (!session.send(commands, session.newId())) {
      const reason = getState().message?.text ?? "The song refused the change.";
      // The user did nothing wrong, so they must not see this error.
      session.tell(null);
      throw new ToolError(reason);
    }
    session.tell(`Agent: ${text}.`);
    return { value: { done: text, ...answer(getSong()) } };
  }

  /** Go back or forward in the history. */
  function moveInHistory(isPossible: boolean, name: "undo" | "redo"): ToolResult {
    if (!isPossible) throw new ToolError(`There is nothing to ${name}.`);
    session[name]();
    session.tell(`Agent: ${name}.`);
    return { value: { done: name } };
  }

  /** Stop the playback, if there is one. */
  function stop(): void {
    if (getState().isPlaying) session.togglePlay();
  }

  const others: OtherTools = {
    get_song: () => ({ value: describeSong(getSong(), getState()) }),
    get_notes: (args) => ({ value: describeNotes(getSong(), args) }),
    list_sounds: (args) => ({ value: describeSounds(args) }),
    undo: () => moveInHistory(getState().canUndo, "undo"),
    redo: () => moveInHistory(getState().canRedo, "redo"),
    show: (args) => {
      const song = getSong();
      const hasBars = args.from_bar !== undefined || args.to_bar !== undefined;
      const range = barRange(song, args);
      const track = args.track === undefined ? null : findTrack(song, args.track);
      session.setTab("song");
      if (track) session.openTrack(track.id);
      if (hasBars) session.setRange(range);
      const visible = getState().range;
      return { value: { visible_bars: [visible.from + 1, visible.to] } };
    },
    play: ({ from_bar }) => {
      const start = from_bar === undefined ? getState().startTick : tickAt(getSong(), from_bar, 1);
      stop();
      session.setStart(start);
      session.togglePlay();
      return { value: { is_playing: getState().isPlaying } };
    },
    stop: () => {
      stop();
      return { value: { is_playing: false } };
    },
    export_audio: async (args) => {
      const { title, files } = await exportAudio(getSong(), args, renderAudio);
      const { main, start } = files;
      return { value: { title }, audio: start ? [main, start] : [main] };
    },
    export_song: () => {
      const song = getSong();
      return { value: { title: song.title, json: serialiseSong(song) } };
    },
    import_song: async (args) => ({ value: await importSong(session, library, args) }),
    measure_audio: async (args) => ({ value: await measureAudio(getSong(), args, renderAudio) }),
    list_songs: async () => ({ value: await listSongs(session, browserLibrary()) }),
    save_song: async (args) => ({ value: await saveSong(session, browserLibrary(), args) }),
    open_song: async (args) => ({ value: await openSong(session, browserLibrary(), args) }),
    delete_song: async (args) => ({ value: await deleteSong(session, browserLibrary(), args) }),
    check_storage: async () => ({ value: await checkStorage(browserLibrary()) }),
  };

  return async (name, args) => {
    try {
      if (Object.hasOwn(EDITS, name)) {
        // The table and the arguments have the same name, but the compiler cannot see that.
        const makeEdit = EDITS[name as EditName] as MakeEdit<EditName>;
        const result = edit(makeEdit(getSong(), args as ToolArgs<EditName>, session.newId));
        // Without this, the next save would write the new song over the one before.
        if (name === "new_song") session.setSavedName(null);
        return result;
      }
      const run = others[name as keyof OtherTools] as (args: unknown) => Promise<ToolResult>;
      return await run(args);
    } catch (reason) {
      const isExpected = [ToolError, SongError, InstrumentError].some((kind) => reason instanceof kind);
      // Other errors are mistakes in the program. They must be visible in the console.
      if (!isExpected) console.error(reason);
      throw reason;
    }
  };
}
