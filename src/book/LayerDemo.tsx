// An example that the reader builds from layers: each one is a group of hits that can be on
// or off, also while the example plays.

import { useState, useSyncExternalStore } from "react";
import type { JSX } from "react";
import { randomId } from "../editor/randomId.ts";
import { applyCommand, createSong } from "../song/commands.ts";
import type { Song } from "../song/model.ts";
import { AppletFrame, PlayButton, useIsPlaying } from "./AppletFrame.tsx";
import type { Demo } from "./book.ts";
import { DrumRoll } from "./DrumRoll.tsx";
import { writeHits } from "./drumPatterns.ts";
import type { Hit } from "./drumPatterns.ts";
import { startPart } from "./parts.ts";

/** A group of hits with a switch. */
export interface Layer {
  readonly name: string;
  readonly hits: readonly Hit[];
  /** On at the start. */
  readonly isOn: boolean;
  /** Hits of other layers that this one replaces: all from this tick up. */
  readonly replacesFrom?: number;
}

/** What an example contains. */
export interface LayerExample {
  readonly title: string;
  readonly bars: number;
  readonly tempo: number;
  readonly layers: readonly Layer[];
}

/** Make the song of an example, with some of its layers. */
export function songOfLayers(example: LayerExample, isOn: (layer: Layer) => boolean): Song {
  const layers = example.layers.filter(isOn);
  const hits = layers.flatMap((layer) =>
    layer.hits.filter(({ start }) =>
      layers.every(({ replacesFrom }, index) =>
        layers[index] === layer || replacesFrom === undefined || start < replacesFrom,
      ),
    ),
  );
  const empty = createSong({ bars: example.bars, tempo: example.tempo });
  const commands = [...startPart(empty, "drums", randomId), writeHits("drums", hits, randomId)];
  return commands.reduce(applyCommand, empty);
}

/** Properties of `LayerDemo`. */
export interface LayerDemoProps {
  example: LayerExample;
  /** Its song must be the one that `songOfLayers` makes from the first state of the layers. */
  demo: Demo;
}

/** Show an example, with a switch for each layer. */
export function LayerDemo({ example, demo }: LayerDemoProps): JSX.Element {
  const { store, player } = demo;
  const song = useSyncExternalStore(store.subscribe, store.getSong);
  const isPlaying = useIsPlaying(player);
  const [namesOn, setNamesOn] = useState<readonly string[]>(() =>
    example.layers.filter(({ isOn }) => isOn).map(({ name }) => name),
  );

  /** Turn a layer on or off. The player goes on with the new song. */
  function toggle(name: string): void {
    const next = namesOn.includes(name)
      ? namesOn.filter((other) => other !== name)
      : [...namesOn, name];
    setNamesOn(next);
    store.replaceSong(songOfLayers(example, (layer) => next.includes(layer.name)));
  }

  return (
    <AppletFrame title={example.title}>
      <div className="ss-book-tools">
        <PlayButton
          isPlaying={isPlaying}
          onToggle={() => (isPlaying ? player.stop() : player.play())}
        />
        {example.layers.map(({ name }) => (
          <label key={name} className="ss-book-check">
            <input type="checkbox" checked={namesOn.includes(name)} onChange={() => toggle(name)} />
            {name}
          </label>
        ))}
      </div>
      <DrumRoll
        player={player}
        song={song}
        trackId="drums"
        range={{ from: 0, to: song.bars }}
        grid="1/8"
        tool="select"
        selection={[]}
        onSelect={() => {}}
        onEdit={() => {}}
        newId={randomId}
        readOnly
      />
    </AppletFrame>
  );
}
