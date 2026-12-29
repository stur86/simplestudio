// The editor of the melody guesser: the piano roll of the studio on the draft, with zoom and
// scroll, and lines that show what was heard.

import { useMemo, useRef } from "react";
import type { JSX, KeyboardEvent as ReactKeyboardEvent, ReactNode } from "react";
import { rollPitches, widestLength, zoomIn, zoomOut, zoomOutFully } from "../editor/geometry.ts";
import type { BarRange } from "../editor/geometry.ts";
import { PianoRoll } from "../editor/PianoRoll.tsx";
import { Playhead } from "../editor/Playhead.tsx";
import { SongMap } from "../editor/SongMap.tsx";
import { TimeRuler } from "../editor/TimeRuler.tsx";
import { cssVariables, isInRange, notesOfTrack, spanPercent } from "../editor/trackView.ts";
import { useFollowPlayback } from "../editor/useFollowPlayback.ts";
import { useRangeWheel } from "../editor/useRangeWheel.ts";
import type { MelodyNote } from "../music/melody.ts";
import { useSession } from "../session/useSession.ts";
import type { Session } from "../session/session.ts";
import type { Song } from "../song/model.ts";
import { isTyping, matchesShortcut } from "../ui/shortcuts.ts";
import { DRAFT_TRACK } from "./melodyDraft.ts";
import type { MelodyDraft } from "./melodyDraft.ts";

/** Properties of `MelodyEditor`. */
export interface MelodyEditorProps {
  draft: MelodyDraft;
  /** What was heard, in ticks. The pitches have fractions. */
  heard: readonly MelodyNote[];
  /** Called before the melody plays, so that the song does not play at the same time. */
  onPlay: () => void;
  /** The settings that made the melody. They are in the editor so that its keys work there too. */
  settings: ReactNode;
}

/** Let the user read, hear and correct the melody. */
export function MelodyEditor({ draft, heard, onPlay, settings }: MelodyEditorProps): JSX.Element {
  const { session, player } = draft;
  const { song, state } = useSession(session);
  const { range, tool, isPlaying } = state;
  const { bars } = song;
  const boxRef = useRef<HTMLDivElement>(null);
  const rulerRef = useRef<HTMLDivElement>(null);
  useRangeWheel(session, boxRef, rulerRef);
  useFollowPlayback(session, player);
  const length = range.to - range.from;
  const rowHeight = length <= 2 ? 20 : 14;

  /** Play from the start marker, or stop. */
  function togglePlay(): void {
    if (!isPlaying) onPlay();
    session.togglePlay();
  }

  return (
    <div ref={boxRef} className="ss-melody-editor" onKeyDown={(event) => handleKey(event, session, togglePlay)}>
      {settings}
      <div className="ss-melody-line">
        <button type="button" className="ss-button" onClick={togglePlay}>
          {isPlaying ? "Stop melody" : "Play melody"}
        </button>
        <span role="group" aria-label="Tool" className="ss-melody-group">
          {(["draw", "select"] as const).map((id) => (
            <button key={id} type="button" className="ss-button" aria-pressed={tool === id} onClick={() => session.setTool(id)}>
              {id === "draw" ? "Draw" : "Select"}
            </button>
          ))}
        </span>
        <span className="ss-melody-group">
          <button type="button" className="ss-button" disabled={!state.canUndo} onClick={session.undo}>
            Undo
          </button>
          <button type="button" className="ss-button" disabled={!state.canRedo} onClick={session.redo}>
            Redo
          </button>
        </span>
        <span role="group" aria-label="Zoom" className="ss-melody-group">
          <button type="button" className="ss-button" disabled={length <= 1} onClick={() => session.setRange(zoomIn(range, bars))}>
            Zoom in
          </button>
          <button
            type="button"
            className="ss-button"
            disabled={length >= widestLength(bars)}
            onClick={() => session.setRange(zoomOut(range, bars))}
          >
            Zoom out
          </button>
          <button
            type="button"
            className="ss-button"
            disabled={length >= widestLength(bars)}
            onClick={() => session.setRange(zoomOutFully(range, bars))}
          >
            Full view
          </button>
        </span>
      </div>
      <SongMap
        song={song}
        range={range}
        onRange={session.setRange}
        renderPlayhead={(shown) => <Playhead player={player} range={shown} song={song} />}
      />
      <div className="ss-melody-music">
        <div ref={rulerRef} className="ss-melody-ruler">
          <TimeRuler
            song={song}
            range={range}
            startTick={state.startTick}
            loop={state.loop}
            onStart={session.setStart}
            onLoop={session.setLoop}
            playhead={<Playhead player={player} range={range} song={song} />}
          />
        </div>
        <PianoRoll
          // A new roll scrolls to its notes.
          key={draft.getRecordingCount()}
          song={song}
          trackId={DRAFT_TRACK}
          range={range}
          grid={state.grid}
          tool={tool}
          rowHeight={rowHeight}
          selection={state.notes}
          onSelect={session.selectNotes}
          onEdit={session.send}
          onPreviewNote={session.previewNote}
          newId={session.newId}
          playhead={
            <>
              <HeardLines song={song} heard={heard} range={range} rowHeight={rowHeight} />
              <Playhead player={player} range={range} song={song} />
            </>
          }
        />
      </div>
      <p className="ss-melody-hint">
        Orange lines: what was heard. Click an empty place to add a note, drag a note to move it, drag its right end to
        change its length, right click to delete it. Ctrl+wheel zooms, Shift+wheel scrolls.
      </p>
    </div>
  );
}

/** The keys that change the melody, with what they do. */
const KEYS: readonly { shortcut: string; run: (session: Session) => void }[] = [
  { shortcut: "Ctrl+Z", run: (session) => session.undo() },
  { shortcut: "Ctrl+Y", run: (session) => session.redo() },
  { shortcut: "Ctrl+Shift+Z", run: (session) => session.redo() },
  { shortcut: "Ctrl+X", run: (session) => session.cut() },
  { shortcut: "Ctrl+C", run: (session) => session.copy() },
  { shortcut: "Ctrl+V", run: (session) => session.paste() },
  { shortcut: "Ctrl+A", run: (session) => session.selectAll() },
  { shortcut: "Delete", run: (session) => session.deleteSelection() },
  { shortcut: "Backspace", run: (session) => session.deleteSelection() },
];

/** Use a key for the melody. It must not change the song behind the window. */
function handleKey(event: ReactKeyboardEvent, session: Session, togglePlay: () => void): void {
  if (event.defaultPrevented || isTyping(event.target)) return;
  if (matchesShortcut(event, "Space")) {
    // On a button, Space presses it, but the song must not start.
    if ((event.target as Element).closest("button")) event.stopPropagation();
    else {
      event.preventDefault();
      if (!event.repeat) togglePlay();
    }
    return;
  }
  const key = KEYS.find(({ shortcut }) => matchesShortcut(event, shortcut));
  if (!key) return;
  // Also if there is nothing to undo or to delete here.
  event.preventDefault();
  key.run(session);
}

/** Properties of `HeardLines`. */
interface HeardLinesProps {
  song: Song;
  heard: readonly MelodyNote[];
  range: BarRange;
  rowHeight: number;
}

/** Show the exact pitches and times of the recording as thin lines over the notes. */
function HeardLines({ song, heard, range, rowHeight }: HeardLinesProps): JSX.Element {
  // The same top row as in the roll.
  const { high } = useMemo(() => rollPitches(notesOfTrack(song, DRAFT_TRACK)), [song]);
  return (
    <div className="ss-melody-heard-lines" aria-hidden>
      {heard
        .filter(({ start, length }) => isInRange(start, length, range, song))
        .map(({ pitch, start, length }) => {
          const { left, width } = spanPercent(start, length, range, song);
          const style = cssVariables({
            "--ss-x": `${left}%`,
            "--ss-w": `${width}%`,
            "--ss-y": `${(high - pitch + 0.5) * rowHeight}px`,
          });
          return <div key={start} className="ss-melody-heard" style={style} />;
        })}
    </div>
  );
}
