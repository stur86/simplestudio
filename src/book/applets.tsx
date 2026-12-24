// All applets, by the name that a page uses in `data-applet`.

import type { JSX } from "react";
import { BeatDemo, YourTempo } from "./BeatControls.tsx";
import { createCountSong } from "./beats.ts";
import type { Book } from "./book.ts";
import { BUILD_A_BEAT, CHANGE_AT_THE_END } from "./drumExamples.ts";
import { DrumWorkshop } from "./DrumWorkshop.tsx";
import { createBookExample } from "./exampleSong.ts";
import { LayerDemo, songOfLayers } from "./LayerDemo.tsx";
import type { LayerExample } from "./LayerDemo.tsx";
import { PartsDemo } from "./PartsDemo.tsx";
import { SongSoFar } from "./SongSoFar.tsx";
import { TitleField } from "./TitleField.tsx";

/** Make an example with layers. */
function layerDemo(book: Book, example: LayerExample): JSX.Element {
  const demo = book.createDemo(songOfLayers(example, ({ isOn }) => isOn));
  return <LayerDemo example={example} demo={demo} />;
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
  "song-so-far": (book) => <SongSoFar book={book} />,
};
