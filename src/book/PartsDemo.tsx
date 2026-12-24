// The example song, with a switch for each part.

import { useSyncExternalStore } from "react";
import type { JSX } from "react";
import { AppletFrame, PlayButton, useIsPlaying } from "./AppletFrame.tsx";
import type { Demo } from "./book.ts";
import { PartList } from "./PartList.tsx";

/** Let the reader hear what each part of a song does. */
export function PartsDemo({ demo: { store, player } }: { demo: Demo }): JSX.Element {
  const song = useSyncExternalStore(store.subscribe, store.getSong);
  const isPlaying = useIsPlaying(player);
  return (
    <AppletFrame title="Four parts, one song">
      <div className="ss-book-tools">
        <PlayButton
          isPlaying={isPlaying}
          onToggle={() => (isPlaying ? player.stop() : player.play())}
        />
      </div>
      <PartList
        song={song}
        player={player}
        onMute={(trackId, muted) => store.dispatch({ type: "setMix", trackId, muted })}
      />
    </AppletFrame>
  );
}
