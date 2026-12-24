// The frame around each applet of the book, and the controls that several applets have.

import { useSyncExternalStore } from "react";
import type { JSX, ReactNode } from "react";
import type { Player } from "../player/player.ts";

/** Properties of `AppletFrame`. */
export interface AppletFrameProps {
  title: string;
  /** Set for an applet that changes the reader's song, so that it looks different. */
  isOwnSong?: boolean;
  children: ReactNode;
}

/** Show an applet with its title. */
export function AppletFrame({ title, isOwnSong = false, children }: AppletFrameProps): JSX.Element {
  return (
    <section
      className={isOwnSong ? "ss-book-applet is-own-song" : "ss-book-applet"}
      aria-label={title}
    >
      <h3 className="ss-book-applet-title">{title}</h3>
      {children}
    </section>
  );
}

/** Tell if a player plays, and render again when that changes. */
export function useIsPlaying(player: Player): boolean {
  return useSyncExternalStore(player.subscribe, player.isPlaying);
}

/** The button that starts or stops the sound of an applet. */
export function PlayButton(props: {
  isPlaying: boolean;
  onToggle: () => void;
  /** The text while nothing plays. Default "Play". */
  label?: string;
  /** Set if there is nothing to hear. */
  disabled?: boolean;
}): JSX.Element {
  const { isPlaying, onToggle, label = "Play", disabled = false } = props;
  return (
    <button
      type="button"
      className={isPlaying ? "ss-button ss-book-play is-playing" : "ss-button ss-book-play"}
      disabled={disabled}
      onClick={onToggle}
    >
      {isPlaying ? "Stop" : label}
    </button>
  );
}
