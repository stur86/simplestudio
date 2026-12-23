// The way from the editor to the store, with the message for a refused change.

import { useCallback, useState } from "react";
import type { SongCommand } from "../song/commands.ts";
import { SongError } from "../song/model.ts";
import type { SongStore } from "../song/store.ts";
import { createBurstKeys } from "./burstKeys.ts";

/** Sends changes to the store. The function keeps its identity. */
export interface SongCommands {
  /** Send commands as one step; with a gesture key, as a step of that drag. */
  send: (commands: SongCommand | SongCommand[], gesture?: string) => void;
  /** Why the song refused the last commands; null if it did not. */
  error: string | null;
}

/** Send commands to a store and keep the message if the song refuses them. */
export function useSongCommands(store: SongStore): SongCommands {
  const [error, setError] = useState<string | null>(null);
  const [burstKeyFor] = useState(() => createBurstKeys());

  const send = useCallback(
    (commands: SongCommand | SongCommand[], gesture?: string) => {
      try {
        store.dispatch(commands, { gesture: gesture ?? volumeGesture(commands, burstKeyFor) });
        setError(null);
      } catch (reason) {
        // Any other error is a mistake in the program, not in what the user wants.
        if (!(reason instanceof SongError)) throw reason;
        setError(reason.message);
      }
    },
    [store, burstKeyFor],
  );

  return { send, error };
}

/** Give the key that joins the many changes of one volume slider; undefined for the rest. */
function volumeGesture(
  commands: SongCommand | SongCommand[],
  burstKeyFor: (control: string) => string,
): string | undefined {
  if (Array.isArray(commands) || commands.type !== "setMix") return undefined;
  return commands.volume === undefined ? undefined : burstKeyFor(`volume ${commands.trackId}`);
}
