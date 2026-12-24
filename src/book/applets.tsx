// All applets, by the name that a page uses in `data-applet`.

import type { JSX } from "react";
import { randomId } from "../editor/randomId.ts";
import { applyCommand } from "../song/commands.ts";
import { BASS_IDEAS, CHORD_PATTERNS, MELODY_IDEAS, writeChords } from "./accompaniment.ts";
import { BeatDemo, YourTempo } from "./BeatControls.tsx";
import { createCountSong } from "./beats.ts";
import type { Book } from "./book.ts";
import { ProgressionDemo, YourChords } from "./ChordBoard.tsx";
import { ChordExplorer, ScaleChords } from "./ChordExplorer.tsx";
import { createExample } from "./createExample.ts";
import { BUILD_A_BEAT, CHANGE_AT_THE_END } from "./drumExamples.ts";
import { DrumWorkshop } from "./DrumWorkshop.tsx";
import { createBookExample } from "./exampleSong.ts";
import { FormWorkshop } from "./FormWorkshop.tsx";
import { FIRST_SCALE } from "./harmony.ts";
import { LayerDemo, songOfLayers } from "./LayerDemo.tsx";
import type { LayerExample } from "./LayerDemo.tsx";
import { NoteWorkshop } from "./NoteWorkshop.tsx";
import { createSilence } from "./oneShot.ts";
import { PartsDemo } from "./PartsDemo.tsx";
import { PatternChooser } from "./PatternChooser.tsx";
import { chordsOfIdea, PROGRESSIONS } from "./progressions.ts";
import { ChordTable, DrumTable, ProgressionTable, ScaleTable } from "./ReferenceTables.tsx";
import { ScaleExplorer, YourScale } from "./ScaleApplets.tsx";
import { SoundWorkshop } from "./SoundWorkshop.tsx";
import { SongSoFar } from "./SongSoFar.tsx";
import { TitleField } from "./TitleField.tsx";
import { VariantDemo } from "./VariantDemo.tsx";
import {
  FOUR_PATTERNS,
  IN_OR_OUT,
  LOOP_OR_FORM,
  MAJOR_OR_MINOR,
  MELODY_STEPS,
  SAME_SONG_OTHER_SOUNDS,
} from "./variants.ts";
import type { VariantExample } from "./variants.ts";

/** Make an example with layers. */
function layerDemo(book: Book, example: LayerExample): JSX.Element {
  const demo = book.createDemo(songOfLayers(example, ({ isOn }) => isOn));
  return <LayerDemo example={example} demo={demo} />;
}

/** Make an example with several versions. */
function variantDemo(book: Book, example: VariantExample): JSX.Element {
  return <VariantDemo example={example} demo={book.createDemo(example.variants[0]!.createSong())} />;
}

/** Make the example with four chords, which starts as the example song does. */
function progressionDemo(book: Book): JSX.Element {
  const empty = createExample({ bars: 4, tempo: 105, chords: [] });
  const chords = chordsOfIdea(PROGRESSIONS[0]!, FIRST_SCALE);
  const song = writeChords(empty, { from: 0, to: 4 }, chords, CHORD_PATTERNS[1]!, randomId).reduce(applyCommand, empty);
  return <ProgressionDemo demo={book.createDemo(song)} />;
}

/** Makes each applet. A page calls a function once for each place that names it. */
export const APPLETS: Readonly<Record<string, (book: Book) => JSX.Element>> = {
  "four-parts": (book) => <PartsDemo demo={book.createDemo(createBookExample())} />,
  "your-idea": (book) => <TitleField book={book} />,
  "count-the-beat": (book) => <BeatDemo demo={book.createDemo(createCountSong(4, 100))} />,
  "your-tempo": (book) => {
    const { beatsPerBar, tempo } = book.session.getSong();
    return <YourTempo book={book} demo={book.createDemo(createCountSong(beatsPerBar, tempo))} />;
  },
  "build-a-beat": (book) => layerDemo(book, BUILD_A_BEAT),
  "change-at-the-end": (book) => layerDemo(book, CHANGE_AT_THE_END),
  "your-drums": (book) => <DrumWorkshop book={book} />,
  "random-notes": (book) => variantDemo(book, IN_OR_OUT),
  "scale-explorer": (book) => <ScaleExplorer demo={book.createDemo(createSilence())} />,
  "major-or-minor": (book) => variantDemo(book, MAJOR_OR_MINOR),
  "your-scale": (book) => <YourScale book={book} demo={book.createDemo(createSilence())} />,
  "chord-explorer": (book) => <ChordExplorer demo={book.createDemo(createSilence())} />,
  "scale-chords": (book) => <ScaleChords demo={book.createDemo(createSilence())} />,
  "your-home-chord": (book) => <YourChords book={book} title="Your home chord" onlyHome />,
  progression: progressionDemo,
  "your-progression": (book) => <YourChords book={book} title="Your progression" />,
  "melody-steps": (book) => variantDemo(book, MELODY_STEPS),
  "your-melody": (book) => (
    <NoteWorkshop book={book} partId="melody" title="Your melody" name="melody" ideas={MELODY_IDEAS} />
  ),
  "chord-patterns": (book) => variantDemo(book, FOUR_PATTERNS),
  "your-pattern": (book) => <PatternChooser book={book} />,
  "your-bass": (book) => (
    <NoteWorkshop book={book} partId="bass" title="Your bass" name="bass line" ideas={BASS_IDEAS} />
  ),
  "loop-or-form": (book) => variantDemo(book, LOOP_OR_FORM),
  "your-sections": (book) => <FormWorkshop book={book} />,
  "other-sounds": (book) => variantDemo(book, SAME_SONG_OTHER_SOUNDS),
  "your-sounds": (book) => <SoundWorkshop book={book} />,
  "scale-table": (book) => <ScaleTable demo={book.createDemo(createSilence())} />,
  "chord-table": (book) => <ChordTable demo={book.createDemo(createSilence())} />,
  "progression-table": (book) => <ProgressionTable demo={book.createDemo(createSilence())} />,
  "drum-table": (book) => <DrumTable demo={book.createDemo(createSilence())} />,
  "song-so-far": (book) => <SongSoFar book={book} />,
};
