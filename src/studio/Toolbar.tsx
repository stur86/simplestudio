// The buttons above the song. Each one does the same as an item of the menus.

import { useId } from "react";
import type { JSX, ReactNode } from "react";
import { GRIDS, widestLength, zoomIn, zoomOut, zoomOutFully } from "../editor/geometry.ts";
import type { GridId } from "../editor/geometry.ts";
import { CHORD_GROUPS, SINGLE_NOTE } from "../music/chords.ts";
import type { Session, SessionState } from "../session/session.ts";
import { useSession } from "../session/useSession.ts";
import { SONG_LIMITS } from "../song/model.ts";
import type { BeatsPerBar, Song } from "../song/model.ts";
import { CommitField } from "../ui/CommitField.tsx";
import type { MenuItem } from "../ui/Menu.tsx";

const GRID_IDS = Object.keys(GRIDS) as GridId[];
const BEATS_CHOICES: readonly BeatsPerBar[] = [2, 3, 4];

/** Properties of `Toolbar`. */
export interface ToolbarProps {
  session: Session;
  /** What the Song Map tab can do with bars. */
  barMenu: readonly MenuItem[];
}

/** Show the most used actions and the settings of the song. */
export function Toolbar(props: ToolbarProps): JSX.Element {
  const { session, barMenu } = props;
  const { song, state } = useSession(session);
  const parts: PartProps = { session, song, state };
  if (state.tab === "map") {
    return (
      <div className="ss-toolbar" role="toolbar" aria-label="Tools">
        <PlayButtons {...parts} />
        <BarButtons items={barMenu} />
        <HistoryButtons {...parts} />
        <SongSettings {...parts} />
      </div>
    );
  }
  return (
    <div className="ss-toolbar" role="toolbar" aria-label="Tools">
      <PlayButtons {...parts} />
      <ToolButtons {...parts} />
      <ChordChoice {...parts} />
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
      <Toggle isOn={state.tool === "chords"} onClick={() => session.setTool("chords")}>
        Chords
      </Toggle>
    </div>
  );
}

/** Show the chords that the Draw tool can add. Only a note track can have them. */
function ChordChoice({ session, song, state }: PartProps): JSX.Element {
  const track = song.tracks.find(({ id }) => id === state.trackId);
  return (
    <div className="ss-select ss-toolbar-select">
      <select
        className="ss-select-input ss-toolbar-chord"
        aria-label="Chord"
        title="What a click adds with the Draw tool. The clicked note is the root of the chord."
        value={state.chord}
        disabled={track?.rows !== undefined || track?.chords !== undefined}
        onChange={(event) => session.setChord(event.currentTarget.value)}
      >
        <option value={SINGLE_NOTE.id}>{SINGLE_NOTE.name}</option>
        {CHORD_GROUPS.map(({ name, chords }) => (
          <optgroup key={name} label={name}>
            {chords.map(({ id, name: chordName }) => (
              <option key={id} value={id}>
                {chordName}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </div>
  );
}

/** Show a button for each item of the menu for bars. */
function BarButtons({ items }: { items: readonly MenuItem[] }): JSX.Element {
  return (
    <div className="ss-toolbar-group">
      {items.map((item) =>
        item === "separator" ? null : (
          <button
            key={item.label}
            type="button"
            className="ss-button"
            title={item.shortcut}
            disabled={item.disabled}
            onClick={item.run}
          >
            {item.label}
          </button>
        ),
      )}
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
  const { tab, range } = state;
  const { bars } = song;
  // As in the menus: the user must not change a view that another tab covers.
  const isHidden = tab !== "song";
  const visibleBars = range.to - range.from;
  const isClosest = isHidden || visibleBars <= 1;
  const isWidest = isHidden || visibleBars >= widestLength(bars);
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
        disabled={isWidest}
        onClick={() => session.setRange(zoomOut(range, bars))}
      >
        Zoom out
      </button>
      <button
        type="button"
        className="ss-button"
        disabled={isWidest}
        onClick={() => session.setRange(zoomOutFully(range, bars))}
      >
        Full view
      </button>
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
        label="Beats"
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
  onClick: () => void;
  /** The name of the button. */
  children: ReactNode;
}

/** Show a button that is on or off. */
function Toggle({ isOn, onClick, children }: ToggleProps): JSX.Element {
  return (
    <button
      type="button"
      className="ss-button"
      aria-pressed={isOn}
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
