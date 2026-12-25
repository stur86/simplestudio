// The rhythm of a chord track: a roll with only one line, below the bars of the chords.
//
// The roll edits the notes of a song. So the hits become the notes of a small song that exists
// only here, and the changes of that song become new rhythms of the bars.

import { useMemo, useRef, useState } from "react";
import type { JSX, ReactNode } from "react";
import { applyCommand } from "../song/commands.ts";
import type { SongCommand } from "../song/commands.ts";
import type { ChordHit, ChordTrack, Song, SongNote } from "../song/model.ts";
import { barTicks, chordsOfTrack, instrumentOf } from "../song/query.ts";
import type { NoteRef } from "./edits.ts";
import type { BarRange, GridId } from "./geometry.ts";
import { PianoRoll } from "./PianoRoll.tsx";
import type { Tool } from "./PianoRoll.tsx";
import { cssVariables, spanPercent } from "./trackView.ts";

/** Height of the line in pixels. */
const LINE_HEIGHT = 30;

/** Properties of `BeatLine`. */
export interface BeatLineProps {
  song: Song;
  track: ChordTrack;
  /** The visible bars. */
  range: BarRange;
  grid: GridId;
  tool: Tool;
  playhead: ReactNode;
  /** As `onEdit` of the roll: the whole change since the gesture began. */
  onEdit: (commands: SongCommand[], gesture: string) => void;
  newId: () => string;
}

/** What the line must remember of the last gesture. */
interface Gesture {
  id: string;
  /** The line at the start. The commands of a gesture always count from there. */
  line: Song;
  /** The selection of the gesture, with the ids that the notes had in it. */
  selection: readonly NoteRef[];
  /** The ids that these notes have on the line now. */
  newIds: ReadonlyMap<string, string>;
}

/** Let the user draw, move and resize the hits of each bar. */
export function BeatLine(props: BeatLineProps): JSX.Element {
  const { song, track, range, grid, tool, playhead, onEdit, newId } = props;
  const line = useMemo(() => lineSong(song, track), [song, track]);
  const [selection, setSelection] = useState<readonly NoteRef[]>([]);
  const last = useRef<Gesture | null>(null);

  /** Turn a change of the line into new rhythms. */
  function edit(commands: SongCommand[], id: string): void {
    const gesture = last.current?.id === id ? last.current : { id, line, selection };
    const notes = notesAfter(gesture.line, commands);
    const changes = rhythmChanges(song, track.id, gesture.line, notes);
    // A hit cannot go to a bar without a chord. The gesture then has no effect.
    const shown = changes ? notes : lineNotes(gesture.line);
    const newIds = new Map(shown.map((note) => [note.id, hitId(note.start)]));
    last.current = { ...gesture, newIds };
    setSelection(withNewIds(gesture.selection, newIds));
    onEdit(changes ?? [], id);
  }

  /** Take the selection of the roll, which can have a note that the user draws now. */
  function select(refs: readonly NoteRef[]): void {
    const gesture = last.current;
    const isDrawn = ({ noteId }: NoteRef) =>
      gesture?.newIds.has(noteId) && !lineNotes(gesture.line).some(({ id }) => id === noteId);
    if (gesture && refs.some(isDrawn)) {
      last.current = { ...gesture, selection: refs };
      setSelection(withNewIds(refs, gesture.newIds));
    } else {
      setSelection(refs);
    }
  }

  return (
    <div className="ss-beat-line">
      <PianoRoll
        song={line}
        trackId={track.id}
        range={range}
        grid={grid}
        tool={tool}
        lineName="Rhythm"
        rowHeight={LINE_HEIGHT}
        selection={selection}
        onSelect={select}
        onEdit={edit}
        playhead={
          <>
            <Gaps song={song} trackId={track.id} range={range} />
            {playhead}
          </>
        }
        newId={newId}
      />
    </div>
  );
}

/** Cover the bars without a chord, which can have no hits. */
function Gaps({ song, trackId, range }: { song: Song; trackId: string; range: BarRange }) {
  const filled = new Set(chordsOfTrack(song, trackId).map(({ bar }) => bar));
  const ticks = barTicks(song);
  return Array.from({ length: range.to - range.from }, (_, index) => range.from + index)
    .filter((bar) => !filled.has(bar))
    .map((bar) => {
      const { left, width } = spanPercent(bar * ticks, ticks, range, song);
      const style = cssVariables({ "--ss-x": `${left}%`, "--ss-w": `${width}%` });
      return <div key={bar} className="ss-beat-line-gap" aria-hidden style={style} />;
    });
}

/** Give the id of a hit on the line. Only one hit can start at a tick. */
function hitId(tick: number): string {
  return String(tick);
}

/** Make a song with the hits of all bars as notes on the one row of a drum track. */
function lineSong(song: Song, track: ChordTrack): Song {
  const { instrumentId, id, volume, muted, solo } = track;
  const notes = chordsOfTrack(song, id).flatMap(({ bar, rhythm }) =>
    rhythm.map((hit) => {
      const start = bar * barTicks(song) + hit.start;
      return { ...hit, id: hitId(start), start, pitch: 0 };
    }),
  );
  const rows = [{ instrumentId, pitch: 60 }];
  return {
    ...song,
    instruments: [instrumentOf(song, track)],
    tracks: [{ id, volume, muted, solo, rows, notes }],
    // The copies of a section are usual bars here. The song itself keeps them the same.
    sections: [],
    placements: [],
  };
}

/** Give the notes of a line. */
function lineNotes(line: Song): readonly SongNote[] {
  return line.tracks[0]?.notes ?? [];
}

/** Give the notes after a change of the line: first those that stay, then the new and changed ones. */
function notesAfter(line: Song, commands: readonly SongCommand[]): SongNote[] {
  const before = new Map(lineNotes(line).map((note) => [note.id, note]));
  const isSame = (note: SongNote) => {
    const old = before.get(note.id);
    return old?.start === note.start && old.length === note.length && old.velocity === note.velocity;
  };
  const notes = lineNotes(commands.reduce(applyCommand, line));
  return [...notes.filter(isSame), ...notes.filter((note) => !isSame(note))];
}

/**
 * Make the commands for the bars whose rhythm is not as on the line before.
 *
 * @param notes - As `notesAfter` gives them. Of two hits at one place the later one stays.
 * @returns Null if a hit is in a bar without a chord.
 */
function rhythmChanges(
  song: Song,
  trackId: string,
  line: Song,
  notes: readonly SongNote[],
): SongCommand[] | null {
  const ticks = barTicks(song);
  const filled = new Set(chordsOfTrack(song, trackId).map(({ bar }) => bar));
  const before = hitsOfBars(lineNotes(line), ticks);
  const after = hitsOfBars(notes, ticks);
  if ([...after.keys()].some((bar) => !filled.has(bar))) return null;

  // First the bars that only lose hits. If a hit goes from one copy of a bar to another one, the
  // two commands change the same rhythm, and the one with the hit must win.
  const emptied = [...before.keys()].filter((bar) => !after.has(bar));
  const changed = [...after.keys()].filter((bar) => !isSameRhythm(before.get(bar), after.get(bar)));
  const old = new Set(lineNotes(line).map(({ start }) => start));
  const getsHit = (bar: number) =>
    (after.get(bar) ?? []).length > (before.get(bar) ?? []).length ||
    (after.get(bar) ?? []).some(({ start }) => !old.has(bar * ticks + start));
  return [...emptied, ...changed.filter((bar) => !getsHit(bar)), ...changed.filter(getsHit)].map(
    (bar) => ({ type: "setRhythm", trackId, bar, rhythm: after.get(bar) ?? [] }),
  );
}

/** Give the hits of each bar that has some. */
function hitsOfBars(notes: readonly SongNote[], ticksPerBar: number): Map<number, ChordHit[]> {
  const bars = new Map<number, ChordHit[]>();
  for (const { start, length, velocity } of notes) {
    const bar = Math.floor(start / ticksPerBar);
    const hits = bars.get(bar) ?? [];
    hits.push({ start: start - bar * ticksPerBar, length, velocity });
    bars.set(bar, hits);
  }
  return bars;
}

/** Tell if two lists have the same hits in the same order. */
function isSameRhythm(a: readonly ChordHit[] = [], b: readonly ChordHit[] = []): boolean {
  return (
    a.length === b.length &&
    a.every(({ start, length, velocity }, index) => {
      const other = b[index]!;
      return start === other.start && length === other.length && velocity === other.velocity;
    })
  );
}

/** Give the references their new ids. Notes that are gone have none. */
function withNewIds(refs: readonly NoteRef[], newIds: ReadonlyMap<string, string>): NoteRef[] {
  return refs.flatMap((ref) => {
    const noteId = newIds.get(ref.noteId);
    return noteId === undefined ? [] : [{ ...ref, noteId }];
  });
}
