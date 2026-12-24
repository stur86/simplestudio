// What the grids of the reader's own parts have in common: the playback of the visible bars,
// undo, the steps, and the buttons that show other bars.

import { useEffect, useLayoutEffect, useState } from "react";
import type { JSX } from "react";
import type { BarRange, GridId } from "../editor/geometry.ts";
import { useFollowPlayback } from "../editor/useFollowPlayback.ts";
import type { Session } from "../session/session.ts";
import { useSession } from "../session/useSession.ts";
import type { Song } from "../song/model.ts";
import { barTicks } from "../song/query.ts";
import { PlayButton } from "./AppletFrame.tsx";
import type { Book } from "./book.ts";
import type { PartId } from "./parts.ts";
import { regionAt, wholeSong } from "./writing.ts";

/** The number of bars that a grid shows. More would make the steps too small. */
const VISIBLE_BARS = 2;

/** The grids, in simple words. The names in brackets are those of the studio. */
const GRID_NAMES: readonly (readonly [GridId, string])[] = [
  ["1/4", "Beats (1/4)"],
  ["1/8", "Half beats (1/8)"],
  ["1/16", "Quarter beats (1/16)"],
];

/** Repeat some bars of the reader's song, from the first of them. */
export function playBars(session: Session, bars: BarRange): void {
  session.setLoop(bars);
  session.setStart(bars.from * barTicks(session.getSong()));
}

/** The playback of an applet with a grid. */
export interface GridPlayback {
  playsAll: boolean;
  setPlaysAll: (isAll: boolean) => void;
  togglePlay: () => void;
  /** Show other bars, and play them if the old ones play. */
  showBars: (bars: BarRange) => void;
}

/** Let an applet edit one part of the reader's song, with some of its bars visible. */
export function useGridPlayback({ session, player }: Book, partId: PartId): GridPlayback {
  const { song, state } = useSession(session);
  const { range, isPlaying } = state;
  const [playsAll, setPlaysAll] = useState(false);
  useFollowPlayback(session, player);

  // The session plays a single note with the sound of the selected track.
  useEffect(() => session.selectTrack(partId), [session, partId]);

  // A session starts with more bars, also when it gets the song of another page. A layout
  // effect, so that the reader never sees them.
  useLayoutEffect(() => {
    if (range.to - range.from > VISIBLE_BARS) {
      session.setRange({ from: range.from, to: range.from + VISIBLE_BARS });
    }
  }, [session, range]);

  const play = (isAll: boolean, visible: BarRange) =>
    playBars(session, isAll ? wholeSong(song) : visible);

  return {
    playsAll,
    setPlaysAll(isAll) {
      setPlaysAll(isAll);
      if (isPlaying) play(isAll, range);
    },
    togglePlay() {
      if (!isPlaying) play(playsAll, range);
      session.togglePlay();
    },
    showBars(bars) {
      session.setRange(bars);
      if (isPlaying && !playsAll) play(false, bars);
    },
  };
}

/** The buttons that undo and redo a change of the song. */
export function HistoryButtons({ session }: { session: Session }): JSX.Element {
  const { state } = useSession(session);
  return (
    <>
      <button type="button" className="ss-button" disabled={!state.canUndo} onClick={session.undo}>
        Undo
      </button>
      <button type="button" className="ss-button" disabled={!state.canRedo} onClick={session.redo}>
        Redo
      </button>
    </>
  );
}

/** The tools above a grid. */
export function GridTools(props: { session: Session; playback: GridPlayback }): JSX.Element {
  const { session, playback } = props;
  const { state } = useSession(session);
  return (
    <div className="ss-book-tools">
      <PlayButton isPlaying={state.isPlaying} onToggle={playback.togglePlay} />
      <label className="ss-book-check">
        <input
          type="checkbox"
          checked={playback.playsAll}
          onChange={(event) => playback.setPlaysAll(event.currentTarget.checked)}
        />
        Whole song
      </label>
      <HistoryButtons session={session} />
      <Choice
        label="Steps"
        value={state.grid}
        options={GRID_NAMES}
        onChange={(grid) => session.setGrid(grid)}
      />
    </div>
  );
}

/** A list with a label, of which one is chosen. */
export function Choice<Id extends string>(props: {
  label: string;
  value: Id | undefined;
  options: readonly (readonly [id: Id, name: string])[];
  onChange: (id: Id) => void;
}): JSX.Element {
  const { label, value, options, onChange } = props;
  return (
    <label className="ss-select">
      <span className="ss-select-label">{label}</span>
      <select
        className="ss-select-input"
        value={value}
        onChange={(event) => onChange(event.currentTarget.value as Id)}
      >
        {options.map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Let the reader start from an idea in a list. */
export function IdeaPicker<Idea extends { readonly id: string; readonly name: string }>(props: {
  ideas: readonly Idea[];
  onUse: (idea: Idea) => void;
}): JSX.Element {
  const { ideas, onUse } = props;
  const [chosenId, setChosenId] = useState<string | null>(null);
  const chosen = ideas.find(({ id }) => id === chosenId) ?? ideas[0];
  return (
    <div className="ss-book-tools">
      <Choice
        label="Ideas"
        value={chosen?.id}
        options={ideas.map(({ id, name }) => [id, name] as const)}
        onChange={setChosenId}
      />
      <button type="button" className="ss-button" onClick={() => chosen && onUse(chosen)}>
        Use this idea
      </button>
    </div>
  );
}

/** The buttons that show other bars, of the present section if the song has sections. */
export function BarButtons(props: {
  song: Song;
  range: BarRange;
  onShow: (range: BarRange) => void;
}): JSX.Element {
  const { song, range, onShow } = props;
  const region = regionAt(song, range.from);
  const starts = Array.from(
    { length: Math.ceil((region.to - region.from) / VISIBLE_BARS) },
    (_, index) => region.from + index * VISIBLE_BARS,
  );
  return (
    <div className="ss-book-bars" role="group" aria-label="Bars to show">
      {starts.map((from) => {
        const to = Math.min(region.to, from + VISIBLE_BARS);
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

/** The buttons that show another section. There are none in a song without sections. */
export function SectionButtons(props: {
  song: Song;
  range: BarRange;
  onShow: (range: BarRange) => void;
}): JSX.Element | null {
  const { song, range, onShow } = props;
  if (song.sections.length === 0) return null;
  const present = song.placements.find(({ bar }) => bar === regionAt(song, range.from).from);
  return (
    <div className="ss-book-bars" role="group" aria-label="Section to change">
      <span className="ss-select-label">Section</span>
      {song.sections.map(({ id, name }) => (
        <button
          key={id}
          type="button"
          className="ss-button"
          aria-pressed={present?.sectionId === id}
          onClick={() => {
            const from = song.placements.find(({ sectionId }) => sectionId === id)!.bar;
            onShow({ from, to: from + VISIBLE_BARS });
          }}
        >
          {name}
        </button>
      ))}
      <span className="ss-book-small">A change to a section is heard each time it plays.</span>
    </div>
  );
}

/** Show why the song refused a change. */
export function ErrorMessage({ session }: { session: Session }): JSX.Element | null {
  const { state } = useSession(session);
  return state.message?.isError ? <p role="alert">{state.message.text}</p> : null;
}
