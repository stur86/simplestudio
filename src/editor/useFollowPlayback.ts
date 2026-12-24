// The view goes on with the playback.

import { useEffect } from "react";
import type { Player } from "../player/player.ts";
import type { Session } from "../session/session.ts";
import { barTicks } from "../song/query.ts";
import { followRange } from "./geometry.ts";

/** Show other bars when the playback leaves the visible ones, if the user wants this. */
export function useFollowPlayback(session: Session, player: Player): void {
  useEffect(() => {
    /** The next planned frame; null while the player is stopped. */
    let frame: number | null = null;
    /** The position in the last frame, in bars. */
    let before: number | null = null;
    let isPointerDown = false;

    /** Look at the position once for each frame of the screen. */
    function check(): void {
      frame = player.isPlaying() ? requestAnimationFrame(check) : null;
      const tick = player.position();
      // The view must not move away under a drag. After it, `before` is still the last
      // place that was visible, so the view then goes on.
      if (tick === null || isPointerDown) return;
      const song = session.getSong();
      const { range, follow } = session.getState();
      const now = tick / barTicks(song);
      const next = follow ? followRange(range, before, now, song.bars) : null;
      before = now;
      if (next) session.setRange(next);
    }

    /** Start or stop with the player. */
    function restart(): void {
      if (frame !== null) cancelAnimationFrame(frame);
      before = null;
      check();
    }

    const onDown = () => (isPointerDown = true);
    const onUp = () => (isPointerDown = false);
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onUp, true);
    const unsubscribe = player.subscribe(restart);
    restart();
    return () => {
      unsubscribe();
      if (frame !== null) cancelAnimationFrame(frame);
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onUp, true);
    };
  }, [session, player]);
}
