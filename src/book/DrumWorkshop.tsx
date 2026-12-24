// The place where the reader writes the drums of their own song.

import { useEffect, useLayoutEffect, useState } from "react";
import type { JSX } from "react";
import type { BarRange, GridId } from "../editor/geometry.ts";
import { useFollowPlayback } from "../editor/useFollowPlayback.ts";
import { useSession } from "../session/useSession.ts";
import { SONG_LIMITS } from "../song/model.ts";
import type { Song } from "../song/model.ts";
import { barTicks } from "../song/query.ts";
import { Slider } from "../ui/Slider.tsx";
import { AppletFrame, PlayButton } from "./AppletFrame.tsx";
import type { Book } from "./book.ts";
import { DrumRoll } from "./DrumRoll.tsx";
import { DRUM_IDEAS, hasOwnHits, ideaCommands, repeatBarsCommands } from "./drumPatterns.ts";
import { findPart, startPart } from "./parts.ts";

const TRACK_ID = "drums";

/** The number of bars that the grid shows. More would make the steps too small. */
const VISIBLE_BARS = 2;

/** The grids, in simple words. The names in brackets are those of the studio. */
const GRID_NAMES: readonly (readonly [GridId, string])[] = [
  ["1/4", "Beats (1/4)"],
  ["1/8", "Half beats (1/8)"],
  ["1/16", "Quarter beats (1/16)"],
];

/** Let the reader write a drum line, or decide to have none. */
export function DrumWorkshop({ book }: { book: Book }): JSX.Element {
  const { session } = book;
  const { song } = useSession(session);
  const hasDrums = findPart(song, TRACK_ID) !== undefined;

  // The session plays a single hit with the sounds of the selected track.
  useEffect(() => {
    if (hasDrums) session.selectTrack(TRACK_ID);
  }, [session, hasDrums]);

  return (
    <AppletFrame title="Your drums" isOwnSong>
      {hasDrums ? (
        <DrumEditor book={book} />
      ) : (
        <div className="ss-book-empty">
          <p>Your song has no drums yet.</p>
          <button
            type="button"
            className="ss-button ss-book-main"
            onClick={() => session.send(startPart(song, TRACK_ID, session.newId))}
          >
            Add drums
          </button>
        </div>
      )}
    </AppletFrame>
  );
}

/** Show the drum line with its tools. */
function DrumEditor({ book }: { book: Book }): JSX.Element {
  const { session, player } = book;
  const { song, state } = useSession(session);
  const { range, isPlaying } = state;
  const [playsAll, setPlaysAll] = useState(false);
  useFollowPlayback(session, player);

  // A session starts with more bars, also when it gets the song of another page. A layout
  // effect, so that the reader never sees them.
  useLayoutEffect(() => {
    if (range.to - range.from > VISIBLE_BARS) {
      session.setRange({ from: range.from, to: range.from + VISIBLE_BARS });
    }
  }, [session, range]);

  /** Repeat the visible bars, or the whole song. */
  function loop(isAll: boolean, visible: BarRange): void {
    session.setLoop(isAll ? { from: 0, to: song.bars } : visible);
    session.setStart(isAll ? 0 : visible.from * barTicks(song));
  }

  function togglePlay(): void {
    if (!isPlaying) loop(playsAll, range);
    session.togglePlay();
  }

  function showBars(bars: BarRange): void {
    session.setRange(bars);
    if (isPlaying && !playsAll) loop(false, bars);
  }

  function changePlaysAll(isAll: boolean): void {
    setPlaysAll(isAll);
    if (isPlaying) loop(isAll, range);
  }

  function remove(): void {
    if (!hasOwnHits(song, TRACK_ID) || confirm("Remove the drums from your song?")) {
      session.send({ type: "removeTrack", trackId: TRACK_ID });
    }
  }

  return (
    <>
      <div className="ss-book-tools">
        <PlayButton isPlaying={isPlaying} onToggle={togglePlay} />
        <label className="ss-book-check">
          <input
            type="checkbox"
            checked={playsAll}
            onChange={(event) => changePlaysAll(event.currentTarget.checked)}
          />
          Whole song
        </label>
        <button
          type="button"
          className="ss-button"
          disabled={!state.canUndo}
          onClick={session.undo}
        >
          Undo
        </button>
        <button
          type="button"
          className="ss-button"
          disabled={!state.canRedo}
          onClick={session.redo}
        >
          Redo
        </button>
        <label className="ss-select">
          <span className="ss-select-label">Steps</span>
          <select
            className="ss-select-input"
            value={state.grid}
            onChange={(event) => session.setGrid(event.currentTarget.value as GridId)}
          >
            {GRID_NAMES.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <Slider
        label="Tempo"
        min={SONG_LIMITS.tempo.min}
        max={SONG_LIMITS.tempo.max}
        value={song.tempo}
        format={(tempo) => `${Math.round(tempo)}`}
        onChange={(tempo) => session.send({ type: "setTempo", tempo: Math.round(tempo) })}
      />
      <DrumRoll
        player={player}
        song={song}
        trackId={TRACK_ID}
        range={range}
        grid={state.grid}
        tool="draw"
        selection={state.notes}
        onSelect={session.selectNotes}
        onEdit={session.send}
        onPreviewNote={session.previewNote}
        newId={session.newId}
      />
      <div className="ss-book-tools">
        <BarButtons song={song} range={range} onShow={showBars} />
        <button
          type="button"
          className="ss-button"
          onClick={() => {
            session.send(repeatBarsCommands(song, TRACK_ID, range, session.newId));
          }}
        >
          Copy these bars to the whole song
        </button>
      </div>
      <Ideas book={book} />
      <p className="ss-book-small">
        Click to add a hit, or drag along a row to add several. Right-click a hit to delete it.{" "}
        <button type="button" className="ss-book-link" onClick={remove}>
          Remove the drums
        </button>
      </p>
      {state.message?.isError && <p role="alert">{state.message.text}</p>}
    </>
  );
}

/** The buttons that show other bars of the song. */
function BarButtons(props: {
  song: Song;
  range: BarRange;
  onShow: (range: BarRange) => void;
}): JSX.Element {
  const { song, range, onShow } = props;
  const starts = Array.from(
    { length: Math.ceil(song.bars / VISIBLE_BARS) },
    (_, index) => index * VISIBLE_BARS,
  );
  return (
    <div className="ss-book-bars" role="group" aria-label="Bars to show">
      {starts.map((from) => {
        const to = Math.min(song.bars, from + VISIBLE_BARS);
        return (
          <button
            key={from}
            type="button"
            className="ss-button"
            aria-pressed={range.from === from}
            onClick={() => onShow({ from, to })}
          >
            {to === from + 1 ? `Bar ${to}` : `Bars ${from + 1}–${to}`}
          </button>
        );
      })}
    </div>
  );
}

/** Let the reader start from a pattern. */
function Ideas({ book }: { book: Book }): JSX.Element {
  const { session } = book;
  const { song } = useSession(session);
  const ideas = DRUM_IDEAS.filter(({ beatsPerBar }) => beatsPerBar === song.beatsPerBar);
  const [chosenId, setChosenId] = useState<string | null>(null);
  const chosen = ideas.find(({ id }) => id === chosenId) ?? ideas[0];

  /** Write the idea. Hits that the reader wrote do not go without a question. */
  function write(): void {
    if (!chosen) return;
    if (hasOwnHits(song, TRACK_ID) && !confirm("This will replace the drums you wrote. Continue?")) return;
    session.send(ideaCommands(song, TRACK_ID, chosen, session.newId));
  }

  return (
    <div className="ss-book-tools">
      <label className="ss-select">
        <span className="ss-select-label">Ideas</span>
        <select
          className="ss-select-input"
          value={chosen?.id}
          onChange={(event) => setChosenId(event.currentTarget.value)}
        >
          {ideas.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <button type="button" className="ss-button" onClick={write}>
        Use this idea
      </button>
    </div>
  );
}
