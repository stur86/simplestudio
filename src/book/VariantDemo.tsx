// An example in several versions. The reader can go from one to another while it plays.

import { useState, useSyncExternalStore } from "react";
import type { JSX } from "react";
import { songTicks } from "../song/query.ts";
import { AppletFrame, PlayButton, useIsPlaying } from "./AppletFrame.tsx";
import type { Demo } from "./book.ts";
import { PartList } from "./PartList.tsx";
import type { VariantExample } from "./variants.ts";

/** Properties of `VariantDemo`. */
export interface VariantDemoProps {
  example: VariantExample;
  /** Its song must be the one of the first version. */
  demo: Demo;
}

/** Show an example with a button for each version. */
export function VariantDemo({ example, demo }: VariantDemoProps): JSX.Element {
  const { store, player } = demo;
  const song = useSyncExternalStore(store.subscribe, store.getSong);
  const isPlaying = useIsPlaying(player);
  const [chosen, setChosen] = useState(0);

  /** Go to another version. The player goes on with it at the same place. */
  function choose(index: number): void {
    const next = example.variants[index]!.createSong();
    setChosen(index);
    store.replaceSong(next);
    player.setLoop({ from: 0, to: songTicks(next) });
  }

  return (
    <AppletFrame title={example.title}>
      <div className="ss-book-tools">
        <PlayButton
          isPlaying={isPlaying}
          onToggle={() => (isPlaying ? player.stop() : player.play())}
        />
        <div className="ss-book-bars" role="group" aria-label="Version">
          {example.variants.map(({ name }, index) => (
            <button
              key={name}
              type="button"
              className="ss-button"
              aria-pressed={index === chosen}
              onClick={() => choose(index)}
            >
              {name}
            </button>
          ))}
        </div>
      </div>
      <p aria-live="polite">{example.variants[chosen]!.text}</p>
      <PartList song={song} player={player} parts={example.parts} />
    </AppletFrame>
  );
}
