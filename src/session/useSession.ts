// Connects React components to a session.

import { useSyncExternalStore } from "react";
import type { Song } from "../song/model.ts";
import type { Session, SessionState } from "./session.ts";

/** Give the present song and state, and render again after each change of one of them. */
export function useSession(session: Session): { song: Song; state: SessionState } {
  // Two reads, because the song can change while the state stays the same object.
  const song = useSyncExternalStore(session.subscribe, session.getSong);
  const state = useSyncExternalStore(session.subscribe, session.getState);
  return { song, state };
}
