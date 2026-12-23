// A lesson that uses a small part of the song editor: the student writes three notes
// over an accompaniment that cannot change, and the page reacts.

import { useState, useSyncExternalStore, type JSX } from "react";
import { useEngine } from "../applets/EngineContext.tsx";
import { SongEditor } from "../editor/SongEditor.tsx";
import { createInstrument } from "../instruments/instrument.ts";
import { noteName } from "../music/notes.ts";
import { applyCommand, createSong } from "../song/commands.ts";
import type { NewNote, SongCommand } from "../song/commands.ts";
import type { Song } from "../song/model.ts";
import { barTicks, flattenSong } from "../song/query.ts";
import { createSongStore } from "../song/store.ts";
import { createPagePlayer } from "./pagePlayer.ts";

const MELODY = "melody";
const LOCKED = ["chords", "bass"];

/** The notes to write, in order: C5, D5, E5. */
const TARGET = [72, 74, 76];

/** Make a note of the accompaniment. */
function note(id: string, pitch: number, start: number, length: number): NewNote {
  return { id, pitch, start, length, velocity: 0.7 };
}

/** Make the commands that add a track with its own instrument, which has the same id. */
function track(id: string, presetId: string): SongCommand[] {
  return [
    { type: "addInstrument", instrument: createInstrument(id, presetId) },
    { type: "addTrack", trackId: id, instrumentId: id },
  ];
}

/** Make the song of the lesson: two bars of accompaniment and an empty melody. */
function createLessonSong(): Song {
  const chords = [[60, 64, 67], [59, 62, 67]].flatMap((pitches, bar) =>
    pitches.map((pitch) => note(`chord-${bar}-${pitch}`, pitch, bar * 96, 84)),
  );
  const commands: SongCommand[] = [
    ...track(MELODY, "flute"),
    ...track("chords", "electric-piano"),
    ...track("bass", "round-bass"),
    { type: "addNotes", trackId: "chords", notes: chords },
    { type: "addNotes", trackId: "bass", notes: [note("bass-0", 36, 0, 84), note("bass-1", 43, 96, 84)] },
  ];
  return commands.reduce(applyCommand, createSong({ title: "Lesson", bars: 2, tempo: 90 }));
}

/** List the pitches of the melody in the first bar, in the order in which they sound. */
function firstBarMelody(song: Song): number[] {
  return flattenSong(song)
    .filter(({ trackId, start }) => trackId === MELODY && start < barTicks(song))
    .map(({ pitch }) => pitch);
}

/** Tell the student what to do next. */
function adviceFor(pitches: readonly number[]): string {
  if (pitches.length === 0) return "Exercise: write C5, D5 and E5, one after the other, in bar 1.";
  if (pitches.join() === TARGET.join()) {
    return "Well done. Press Play: your three notes climb from the first note of the chord to its third.";
  }
  return `Bar 1 now has ${pitches.map(noteName).join(", ")}. It must be C5, D5, E5.`;
}

/** Show the exercise with its own song. */
export function MelodyLesson(): JSX.Element {
  const engine = useEngine();
  const [store] = useState(() => createSongStore(createLessonSong()));
  const [player] = useState(() => createPagePlayer(engine, store));
  const [trackId, setTrackId] = useState<string | null>(MELODY);
  const song = useSyncExternalStore(store.subscribe, store.getSong);
  const pitches = firstBarMelody(song);
  const isDone = pitches.join() === TARGET.join();

  return (
    <>
      <h2>A melody over a chord</h2>
      <p>
        A melody and a chord agree when they share notes. The first bar below has the chord C major:
        C, E and G. The chords and the bass are locked. The first track is yours.
      </p>
      <p>
        <strong>Try it.</strong> Click in the grid to add a note. Drag a note to move it. Click a
        note with the right mouse button to delete it, or select it and press{" "}
        <em>Delete notes</em>.
      </p>
      <SongEditor
        store={store}
        player={player}
        selectedTrackId={trackId}
        onSelectTrack={setTrackId}
        views={["stacked"]}
        tools={["draw"]}
        features={["mix"]}
        lockedTrackIds={LOCKED}
      />
      <p className={isDone ? "ss-message is-success" : "ss-message"} role="status">
        {adviceFor(pitches)}
      </p>
    </>
  );
}
