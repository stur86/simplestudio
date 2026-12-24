// All applets, by the name that a page uses in `data-applet`.

import type { JSX } from "react";
import type { Book } from "./book.ts";
import { BUILD_A_BEAT, CHANGE_AT_THE_END } from "./drumExamples.ts";
import { DrumWorkshop } from "./DrumWorkshop.tsx";
import { LayerDemo, songOfLayers } from "./LayerDemo.tsx";
import type { LayerExample } from "./LayerDemo.tsx";
import { SongSoFar } from "./SongSoFar.tsx";

/** Make an example with layers. */
function layerDemo(book: Book, example: LayerExample): JSX.Element {
  const demo = book.createDemo(songOfLayers(example, ({ isOn }) => isOn));
  return <LayerDemo example={example} demo={demo} />;
}

/** Makes each applet. A page calls a function once for each place that names it. */
export const APPLETS: Readonly<Record<string, (book: Book) => JSX.Element>> = {
  "build-a-beat": (book) => layerDemo(book, BUILD_A_BEAT),
  "change-at-the-end": (book) => layerDemo(book, CHANGE_AT_THE_END),
  "your-drums": (book) => <DrumWorkshop book={book} />,
  "song-so-far": (book) => <SongSoFar book={book} />,
};
