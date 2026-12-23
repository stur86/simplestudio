// The buttons above the tracks: view, tool, grid, undo and redo.

import { useId, useSyncExternalStore } from "react";
import type { JSX } from "react";
import type { SongStore } from "../song/store.ts";
import type { GridId } from "./geometry.ts";
import type { Tool } from "./PianoRoll.tsx";
import type { EditorView } from "./SongEditor.tsx";

const VIEW_NAMES: Record<EditorView, string> = { stacked: "Stacked", shared: "Shared roll" };
const TOOL_NAMES: Record<Tool, string> = { draw: "Draw", select: "Select" };
const GRID_IDS: readonly GridId[] = ["1/4", "1/8", "1/16", "1/8T"];

/** One choice of the user, with the options that the page permits. */
export interface Choice<Option extends string> {
  options: readonly Option[];
  value: Option;
  onChange: (value: Option) => void;
}

/** Properties of `EditorToolbar`. */
export interface EditorToolbarProps {
  store: SongStore;
  view: Choice<EditorView>;
  tool: Choice<Tool>;
  grid: GridId;
  onGrid: (grid: GridId) => void;
  /** Removes the selected notes; null if none are selected. */
  onDeleteNotes: (() => void) | null;
  /** The notes of the active track cannot change. */
  isLocked: boolean;
}

/** Let the user choose how to see and edit the notes, and take changes back. */
export function EditorToolbar(props: EditorToolbarProps): JSX.Element {
  const { store, view, tool, grid, onGrid, onDeleteNotes, isLocked } = props;
  return (
    <div className="ss-song-editor-toolbar">
      <ChoiceButtons label="View" names={VIEW_NAMES} choice={view} />
      <ChoiceButtons label="Tool" names={TOOL_NAMES} choice={tool} />
      <GridSelect grid={grid} onGrid={onGrid} />
      <HistoryButtons store={store} />
      {/* A touch screen has no Delete key. */}
      {!isLocked && (
        <button
          type="button"
          className="ss-button"
          disabled={onDeleteNotes === null}
          onClick={onDeleteNotes ?? undefined}
        >
          Delete notes
        </button>
      )}
    </div>
  );
}

/** Properties of `ChoiceButtons`. */
interface ChoiceButtonsProps<Option extends string> {
  /** Name of the group. */
  label: string;
  names: Record<Option, string>;
  choice: Choice<Option>;
}

/** Show one button for each option. With only one option there is nothing to choose. */
function ChoiceButtons<Option extends string>(
  props: ChoiceButtonsProps<Option>,
): JSX.Element | null {
  const { label, names, choice } = props;
  const { options, value, onChange } = choice;
  if (options.length < 2) return null;
  return (
    <div className="ss-song-editor-choice" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option}
          type="button"
          className="ss-button"
          aria-pressed={option === value}
          onClick={() => onChange(option)}
        >
          {names[option]}
        </button>
      ))}
    </div>
  );
}

/** Show the choice of the grid step. */
function GridSelect({ grid, onGrid }: Pick<EditorToolbarProps, "grid" | "onGrid">): JSX.Element {
  const id = useId();
  return (
    <div className="ss-select ss-song-editor-grid">
      <label className="ss-select-label" htmlFor={id}>
        Grid
      </label>
      <select
        id={id}
        className="ss-select-input"
        value={grid}
        onChange={(event) => {
          const chosen = GRID_IDS.find((gridId) => gridId === event.currentTarget.value);
          if (chosen) onGrid(chosen);
        }}
      >
        {GRID_IDS.map((gridId) => (
          <option key={gridId} value={gridId}>
            {gridId}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Show the undo and redo buttons. */
function HistoryButtons({ store }: Pick<EditorToolbarProps, "store">): JSX.Element {
  const canUndo = useSyncExternalStore(store.subscribe, store.canUndo);
  const canRedo = useSyncExternalStore(store.subscribe, store.canRedo);
  return (
    <div className="ss-song-editor-history">
      <button type="button" className="ss-button" disabled={!canUndo} onClick={store.undo}>
        Undo
      </button>
      <button type="button" className="ss-button" disabled={!canRedo} onClick={store.redo}>
        Redo
      </button>
    </div>
  );
}
