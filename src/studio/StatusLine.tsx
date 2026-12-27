// The line at the bottom: the last result, or what the mouse does now.

import type { JSX } from "react";
import type { BarRange } from "../editor/geometry.ts";
import type { Tool } from "../editor/PianoRoll.tsx";
import type { Session, SessionState } from "../session/session.ts";
import { useSession } from "../session/useSession.ts";

/** What the mouse does on the Song tab, for each tool. */
const TOOL_HELP: Record<Tool, string> = {
  draw:
    "Draw: click or drag to add a note. Right click deletes one. " +
    "Drag in the lane above a track to make a section.",
  select: "Select: drag around notes to select them. Shift+click adds or removes one.",
  chords:
    "Chords: point at a note to see which chords have it. Click to open the list, then drag a " +
    "chord to a track.",
};

const MAP_HELP =
  "Click a bar to select it. Drag or Shift+click to select more. Right click opens the menu for bars.";
const INSTRUMENTS_HELP = "Computer keys Z to M and Q to I play notes.";

/** Properties of `StatusLine`. */
export interface StatusLineProps {
  session: Session;
  /** Help for a drag that is active now. It has priority over all other texts. */
  hint: string | null;
}

/** Show one text for the user, and the visible bars. */
export function StatusLine(props: StatusLineProps): JSX.Element {
  const { session, hint } = props;
  const { state } = useSession(session);
  const { tab, range, message } = state;
  // A hint covers the message, so its text must not look like an error.
  const isError = hint === null && message !== null && message.isError;

  return (
    <div className="ss-status">
      <span role="status" className={isError ? "ss-status-text is-error" : "ss-status-text"}>
        {hint ?? message?.text ?? helpText(state)}
      </span>
      {tab === "song" && <span className="ss-status-bars">{barsText(range)}</span>}
    </div>
  );
}

/** Tell what the user can do on the open tab. */
function helpText({ tab, tool }: SessionState): string {
  if (tab === "map") return MAP_HELP;
  return tab === "song" ? TOOL_HELP[tool] : INSTRUMENTS_HELP;
}

/** Name the visible bars. Bars count from 1 on the screen. */
function barsText({ from, to }: BarRange): string {
  return to - from === 1 ? `Bar ${to}` : `Bars ${from + 1} to ${to}`;
}
