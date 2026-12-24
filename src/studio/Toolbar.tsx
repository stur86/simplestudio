// The buttons above the song. Each one does the same as an item of the menus.

import { useId } from "react";
import type { JSX, ReactNode } from "react";
import { GRIDS, zoomIn, zoomOut } from "../editor/geometry.ts";
import type { GridId } from "../editor/geometry.ts";
import type { Session, SessionState } from "../session/session.ts";
import { useSession } from "../session/useSession.ts";
import { SONG_LIMITS } from "../song/model.ts";
import type { BeatsPerBar, Song } from "../song/model.ts";
import { CommitField } from "../ui/CommitField.tsx";

const GRID_IDS = Object.keys(GRIDS) as GridId[];
const BEATS_CHOICES: readonly BeatsPerBar[] = [2, 3, 4];

/** Properties of `Toolbar`. */
export interface ToolbarProps {
  session: Session;
}

/** Show the most used actions and the settings of the song. */
export function Toolbar(props: ToolbarProps): JSX.Element {
  const { session } = props;
  const { song, state } = useSession(session);
  const parts: PartProps = { session, song, state };
  return (
    <div className="ss-toolbar" role="toolbar" aria-label="Tools">
      <PlayButtons {...parts} />
      <ToolButtons {...parts} />
      <Choice label="Grid" options={GRID_IDS} value={state.grid} onChange={session.setGrid} />
      <HistoryButtons {...parts} />
      <ViewButtons {...parts} />
      <SongSettings {...parts} />
    </div>
  );
}

/** What each group of the toolbar gets: the session, and its present content. */
interface PartProps {
  session: Session;
  song: Song;
  state: SessionState;
}

/** Show the buttons for the playback. */
function PlayButtons({ session, state }: PartProps): JSX.Element {
  const { isPlaying, loop, follow } = state;
  return (
    <div className="ss-toolbar-group">
      <button
        type="button"
        className={isPlaying ? "ss-button ss-toolbar-play is-playing" : "ss-button ss-toolbar-play"}
        onClick={session.togglePlay}
      >
        {isPlaying ? "Stop" : "Play"}
      </button>
      <Toggle isOn={loop !== null} onClick={session.toggleLoop}>
        Loop
      </Toggle>
      <Toggle isOn={follow} onClick={() => session.setFollow(!follow)}>
        Follow
      </Toggle>
    </div>
  );
}

/** Show the choice of what the mouse does. */
function ToolButtons({ session, state }: PartProps): JSX.Element {
  return (
    <div className="ss-toolbar-group">
      <Toggle isOn={state.tool === "draw"} onClick={() => session.setTool("draw")}>
        Draw
      </Toggle>
      <Toggle isOn={state.tool === "select"} onClick={() => session.setTool("select")}>
        Select
      </Toggle>
    </div>
  );
}

/** Show the undo and redo buttons. */
function HistoryButtons({ session, state }: PartProps): JSX.Element {
  return (
    <div className="ss-toolbar-group">
      <button type="button" className="ss-button" disabled={!state.canUndo} onClick={session.undo}>
        Undo
      </button>
      <button type="button" className="ss-button" disabled={!state.canRedo} onClick={session.redo}>
        Redo
      </button>
    </div>
  );
}

/** Show the buttons that change what is visible on the Song tab. */
function ViewButtons({ session, song, state }: PartProps): JSX.Element {
  const { tab, range, showOthers } = state;
  const { bars } = song;
  // As in the menus: the user must not change a view that another tab covers.
  const isHidden = tab !== "song";
  const visibleBars = range.to - range.from;
  const isClosest = isHidden || visibleBars <= 1;
  const isWhole = isHidden || visibleBars >= bars;
  return (
    <div className="ss-toolbar-group">
      <button
        type="button"
        className="ss-button"
        disabled={isClosest}
        onClick={() => session.setRange(zoomIn(range, bars))}
      >
        Zoom in
      </button>
      <button
        type="button"
        className="ss-button"
        disabled={isWhole}
        onClick={() => session.setRange(zoomOut(range, bars))}
      >
        Zoom out
      </button>
      <button
        type="button"
        className="ss-button"
        disabled={isWhole}
        onClick={() => session.setRange({ from: 0, to: bars })}
      >
        Whole song
      </button>
      <Toggle
        isOn={showOthers}
        disabled={isHidden}
        onClick={() => session.setShowOthers(!showOthers)}
      >
        Other tracks
      </Toggle>
    </div>
  );
}

/** Show the tempo, the length and the beats. The song decides which values are correct. */
function SongSettings({ session, song }: PartProps): JSX.Element {
  return (
    <div className="ss-toolbar-group">
      <NumberField
        label="Tempo"
        value={song.tempo}
        limits={SONG_LIMITS.tempo}
        onChange={(tempo) => session.send({ type: "setTempo", tempo })}
      />
      <NumberField
        label="Bars"
        value={song.bars}
        limits={SONG_LIMITS.bars}
        onChange={(bars) => session.send({ type: "setBars", bars })}
      />
      <Choice
        label="Beats in a bar"
        options={BEATS_CHOICES}
        value={song.beatsPerBar}
        onChange={(beatsPerBar) => session.send({ type: "setBeatsPerBar", beatsPerBar })}
      />
    </div>
  );
}

/** Properties of `Toggle`. */
interface ToggleProps {
  isOn: boolean;
  /** Default false. */
  disabled?: boolean;
  onClick: () => void;
  /** The name of the button. */
  children: ReactNode;
}

/** Show a button that is on or off. */
function Toggle({ isOn, disabled = false, onClick, children }: ToggleProps): JSX.Element {
  return (
    <button
      type="button"
      className="ss-button"
      aria-pressed={isOn}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

/** Properties of `NumberField`. */
interface NumberFieldProps {
  label: string;
  value: number;
  /** Limits for the arrow buttons only. */
  limits: { min: number; max: number };
  onChange: (value: number) => void;
}

/** Show a field for one number. It also reports a wrong number, so that the user sees why. */
function NumberField({ label, value, limits, onChange }: NumberFieldProps): JSX.Element {
  /** Report the typed number. */
  function commit(text: string): void {
    // An empty text becomes 0, which is below all limits, so the song refuses it.
    const next = Number(text);
    // "110.0" is a different text from "110", but the same number.
    if (next !== value) onChange(next);
  }

  return (
    <CommitField
      label={label}
      type="number"
      min={limits.min}
      max={limits.max}
      value={String(value)}
      onCommit={commit}
    />
  );
}

/** Properties of `Choice`. */
interface ChoiceProps<Option extends string | number> {
  label: string;
  options: readonly Option[];
  value: Option;
  onChange: (value: Option) => void;
}

/** Show a list from which the user selects one value. */
function Choice<Option extends string | number>(props: ChoiceProps<Option>): JSX.Element {
  const { label, options, value, onChange } = props;
  const id = useId();
  return (
    <div className="ss-select ss-toolbar-select">
      <label className="ss-select-label" htmlFor={id}>
        {label}
      </label>
      <select
        id={id}
        className="ss-select-input"
        value={value}
        onChange={(event) => {
          // The page gives text; the option has the correct type.
          const text = event.currentTarget.value;
          const chosen = options.find((option) => String(option) === text);
          if (chosen !== undefined) onChange(chosen);
        }}
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </div>
  );
}
