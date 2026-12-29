// What the mouse and the keys do.

import type { JSX } from "react";
import type { ActionMenu } from "../session/actions.ts";
import { Dialog } from "../ui/Dialog.tsx";

/** Properties of `HelpDialog`. */
export interface HelpDialogProps {
  /** The shortcuts come from here, so they are always correct. */
  menus: readonly ActionMenu[];
  onClose: () => void;
}

/** One line of a table: a text for each column. */
type Row = readonly string[];

/** What the mouse does, by the place of the pointer. */
const MOUSE_ROWS: readonly Row[] = [
  ["Track", "Click the arrow", "Open or close the track"],
  ["Track", "Click the name", "Change it"],
  ["Track", "Drag the dots beside the name", "Move the track up or down"],
  ["Lane", "Drag an empty place", "Make a new section"],
  ["Lane", "Click a section", "Select it"],
  ["Lane", "Double click a section", "Show only its bars"],
  ["Lane", "Drag a section", "Move it"],
  ["Lane", "Ctrl+drag a section", "Make an independent copy"],
  ["Lane", "Shift+drag a section", "Make a linked copy"],
  ["Lane", "Right click a section", "Open the Section menu"],
  ["Ruler", "Click", "Set where playback starts"],
  ["Ruler", "Drag", "Set the loop"],
  ["Notes", "Click or drag an empty place (Draw)", "Add a note"],
  ["Notes", "Click with a chord in the toolbar (Draw)", "Add the chord on that note"],
  ["Notes", "Drag an empty place (Select)", "Select the notes in the area"],
  ["Notes", "Click a note", "Select it"],
  ["Notes", "Shift+click a note", "Add it to the selection or remove it"],
  ["Notes", "Drag a note", "Move the selected notes"],
  ["Notes", "Drag the right end of a note", "Change the length of the selected notes"],
  ["Notes", "Right click a note", "Delete it"],
  ["Drums", "Click an empty place (Draw)", "Add a hit"],
  ["Drums", "Drag along a row (Draw)", "Add a hit on each grid step"],
  ["Chords", "Click an empty bar", "Add a chord"],
  ["Chords", "Click a chord", "Select it, to change it below"],
  ["Chords", "Right click a chord", "Delete it"],
  ["Notes", "Click a note or an empty place (Chords)", "Show the chords with that note"],
  ["Chord list", "Click a chord", "Hear it"],
  ["Chord list", "Drag a chord to a chord track", "Set the chord of that bar"],
  ["Chord list", "Drag a chord to a note track", "Add its notes"],
  ["Harmony navigator", "Click a scale or a chord", "Hear it, and see what fits it"],
  ["Harmony navigator", "Drag a chord to a track", "Use it, as from the chord list"],
  ["Harmony navigator", "Click or drag in the piano roll", "Add a note, to find what fits the melody"],
  ["Harmony navigator", "Click a note in the piano roll", "Delete it"],
  ["Harmony navigator", "Drag the title", "Move the window"],
  ["Melody guesser", "Record, or choose an audio file", "Turn one voice into notes"],
  ["Rhythm", "As for notes", "Change when the chord of a bar sounds"],
  ["Map", "Drag the marked bars", "Go to earlier or later bars"],
  ["Map", "Click outside the marked bars", "Go to that place"],
  ["Map", "Drag outside the marked bars", "Show only those bars"],
  ["Map", "Wheel", "Go to earlier or later bars"],
  ["Song Map", "Click a bar", "Select it"],
  ["Song Map", "Drag, or Shift+click a bar", "Select more bars"],
  ["Song Map", "Right click a bar", "Open the menu for bars"],
  ["Music", "Ctrl+wheel", "Zoom in or out"],
  ["Music", "Shift+wheel", "Go to earlier or later bars"],
];

/** Make a row for each item of the menus that has a shortcut. */
function shortcutRows(menus: readonly ActionMenu[]): Row[] {
  return menus
    .flatMap(({ items }) => items)
    .flatMap((item) =>
      item === "separator" || item.shortcut === undefined ? [] : [[item.shortcut, item.label]],
    );
}

/** A table with its name above it. */
function HelpTable(props: { name: string; columns: Row; rows: readonly Row[] }): JSX.Element {
  const { name, columns, rows } = props;
  return (
    <table className="ss-help-table">
      <caption className="ss-help-table-name">{name}</caption>
      <thead>
        <tr>
          {columns.map((column) => (
            <th key={column} scope="col" className="ss-help-table-column">
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.join("|")} className="ss-help-table-row">
            {row.map((text, index) => (
              <td key={columns[index]} className="ss-help-table-cell">
                {text}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Show all mouse actions and shortcuts. */
export function HelpDialog(props: HelpDialogProps): JSX.Element {
  return (
    <Dialog title="Mouse and keys" onClose={props.onClose}>
      <HelpTable name="Mouse" columns={["Place", "Action", "Result"]} rows={MOUSE_ROWS} />
      <HelpTable name="Keys" columns={["Key", "Action"]} rows={shortcutRows(props.menus)} />
    </Dialog>
  );
}
