// The private song of the melody guesser. Its one track has the melody, so that the user can
// correct it with the editor of the studio, and with its own undo history.

import { notesOfTrack } from "../editor/trackView.ts";
import type { Engine } from "../engine/engine.ts";
import { createInstrument } from "../instruments/instrument.ts";
import type { MelodyNote } from "../music/melody.ts";
import type { KeyScale } from "../music/scales.ts";
import { createPlayer } from "../player/player.ts";
import type { Player } from "../player/player.ts";
import { createSession } from "../session/session.ts";
import type { Session } from "../session/session.ts";
import { applyCommand, createSong } from "../song/commands.ts";
import type { SongCommand } from "../song/commands.ts";
import type { Song } from "../song/model.ts";
import { barTicks } from "../song/query.ts";
import { createSongStore } from "../song/store.ts";

/** The id of the only track, and of its instrument. */
export const DRAFT_TRACK = "melody";

/** With more bars than this at the start, the notes are hard to read. */
const FIRST_BARS = 4;

/** How hard the notes are played, 0..1. */
const VELOCITY = 0.8;

/** What the program made from a recording. */
export interface MadeMelody {
  /** The recording. A new object means a new recording. */
  source: object;
  /** In ticks. */
  notes: readonly MelodyNote[];
  scale: KeyScale | null;
}

/** The melody that the user corrects. */
export interface MelodyDraft {
  readonly session: Session;
  readonly player: Player;
  /** Count the recordings, so that the view can start again for each. */
  getRecordingCount(): number;
  /**
   * Put a made melody in place of the present one. For a new recording, the history starts again.
   * For the same recording, this is one undo step, so that the user can get corrections back.
   */
  show(made: MadeMelody, like: Pick<Song, "tempo" | "beatsPerBar">): void;
  /** Stop the sound and free all. */
  dispose(): void;
}

/** Make a draft without notes. */
export function createMelodyDraft(engine: Engine): MelodyDraft {
  const store = createSongStore(emptySong({ tempo: 120, beatsPerBar: 4 }));
  const player = createPlayer({ engine, store });
  const session = createSession({ store, player, engine });
  let recordingCount = 0;
  let last: { source: object; content: string } | null = null;

  /** Make the commands that write a melody. */
  function write({ notes, scale }: MadeMelody, song: Song): SongCommand[] {
    const end = Math.max(0, ...notes.map(({ start, length }) => start + length));
    // One more bar, so that there is space for a note at the end.
    const bars = Math.ceil(end / barTicks(song)) + 1;
    const oldIds = notesOfTrack(song, DRAFT_TRACK).map(({ noteId }) => noteId);
    const added = notes.map((note) => ({ ...note, id: session.newId(), velocity: VELOCITY }));
    return [
      ...(oldIds.length > 0 ? [{ type: "removeNotes", noteIds: oldIds } as const] : []),
      { type: "setBars", bars },
      { type: "setScale", trackId: DRAFT_TRACK, scale },
      ...(added.length > 0 ? [{ type: "addNotes", trackId: DRAFT_TRACK, notes: added } as const] : []),
    ];
  }

  return {
    session,
    player,
    getRecordingCount: () => recordingCount,
    show: (made, like) => {
      const content = JSON.stringify([made.notes, made.scale]);
      const isNew = made.source !== last?.source;
      const isChanged = content !== last?.content;
      last = { source: made.source, content };
      if (!isNew) {
        const song = session.getSong();
        const { tempo, beatsPerBar } = like;
        const commands: SongCommand[] = [
          ...(tempo !== song.tempo ? [{ type: "setTempo", tempo } as const] : []),
          ...(beatsPerBar !== song.beatsPerBar ? [{ type: "setBeatsPerBar", beatsPerBar } as const] : []),
          // A setting without an effect must not remove the corrections of the user.
          ...(isChanged ? write(made, { ...song, beatsPerBar }) : []),
        ];
        if (commands.length > 0) session.send(commands);
        return;
      }
      recordingCount += 1;
      const empty = emptySong(like);
      session.replaceSong(write(made, empty).reduce(applyCommand, empty));
      session.setRange({ from: 0, to: FIRST_BARS });
    },
    dispose: () => {
      session.dispose();
      player.dispose();
    },
  };
}

/** Make a song with one empty track. */
function emptySong({ tempo, beatsPerBar }: Pick<Song, "tempo" | "beatsPerBar">): Song {
  const commands: SongCommand[] = [
    { type: "addInstrument", instrument: createInstrument(DRAFT_TRACK, "electric-piano") },
    { type: "addTrack", trackId: DRAFT_TRACK, instrumentId: DRAFT_TRACK },
  ];
  return commands.reduce(applyCommand, createSong({ bars: 1, tempo, beatsPerBar }));
}
