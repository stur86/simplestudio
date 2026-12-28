// One list of the harmony navigator: the scales or the chords, each in a row with its tags.

import { useLayoutEffect, useRef } from "react";
import type { JSX, PointerEvent as ReactPointerEvent } from "react";
import { cssVariables } from "../editor/trackView.ts";
import type { Guide } from "../music/guides.ts";
import type { Ranked } from "../music/harmonyRank.ts";
import { NOTE_NAMES } from "../music/notes.ts";
import { TagLine } from "./HarmonyTags.tsx";

/** Write some notes, 0..11 above C. */
export function notesText(notes: readonly number[]): string {
  return notes.map((note) => NOTE_NAMES[note]).join(" ");
}

/** Properties of `HarmonyList`. */
export interface HarmonyListProps<Item> {
  kind: "scale" | "chord";
  /** Tells what decides the order. */
  hint: string;
  /** The rows, the best one first. */
  results: readonly Ranked<Item>[];
  /** The only root of the list; null for all. */
  root: number | null;
  onRoot: (root: number | null) => void;
  /** The list goes back to its top when one of these changes, because the best rows are there. */
  orderedBy: readonly [unknown, unknown];
  nameOf: (item: Item) => string;
  guideOf: (item: Item) => Guide | undefined;
  selected: Item | null;
  onChoose: (item: Item) => void;
  /** Called for a press on a row, which can begin a drag. */
  onGrip?: (event: ReactPointerEvent, item: Item) => void;
}

/** Show the list below the choice of its root. */
export function HarmonyList<Item>(props: HarmonyListProps<Item>): JSX.Element {
  const { kind, hint, results, root, onRoot, orderedBy, nameOf, guideOf, selected, onChoose, onGrip } = props;
  const title = kind === "scale" ? "Scales" : "Chords";
  const selectedName = selected && nameOf(selected);
  const listRef = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => {
    if (listRef.current) listRef.current.scrollTop = 0;
  }, orderedBy);

  return (
    <section className="ss-harmony-column" aria-label={title}>
      <div className="ss-harmony-column-head">
        <h3>{title}</h3>
        <span className="ss-harmony-hint" title={hint}>
          {hint}
        </span>
        <select
          className="ss-select-input"
          aria-label={`Root of the ${title.toLowerCase()}`}
          value={root ?? "all"}
          onChange={({ currentTarget: { value } }) => onRoot(value === "all" ? null : Number(value))}
        >
          <option value="all">All roots</option>
          {NOTE_NAMES.map((note, index) => (
            <option key={note} value={index}>
              {note}
            </option>
          ))}
        </select>
      </div>
      <ul ref={listRef} className="ss-harmony-list">
        {results.length === 0 && <li className="ss-harmony-item">Nothing matches.</li>}
        {results.map((result) => {
          const name = nameOf(result.item);
          const guide = guideOf(result.item);
          const isSelected = name === selectedName;
          const percent = result.match === null ? null : `${Math.round(result.match * 100)}%`;
          return (
            <li key={name}>
              <button
                type="button"
                className={`ss-harmony-item is-${kind}`}
                aria-label={percent === null ? name : `${name}, ${percent} match`}
                aria-pressed={isSelected}
                title={guide && `${guide.mood}. ${guide.use}`}
                onPointerDown={onGrip && ((event) => onGrip(event, result.item))}
                onClick={() => onChoose(result.item)}
              >
                <span className="ss-harmony-item-name">{name}</span>
                <span className="ss-harmony-item-outside">
                  {result.outside.length > 0 &&
                    (kind === "chord" ? `${notesText(result.outside)} outside` : `no ${notesText(result.outside)}`)}
                </span>
                {percent !== null && (
                  <span
                    className="ss-harmony-match"
                    title={matchText(result)}
                    style={cssVariables({ "--ss-match": percent })}
                  >
                    {percent}
                  </span>
                )}
                {guide && <TagLine tags={guide.tags} />}
                {isSelected && guide && <span className="ss-harmony-item-use">{guide.use}</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Tell how the match of a row was made. */
function matchText({ outside, melodyShare }: Ranked<unknown>): string {
  const chordText = outside.length === 0 ? null : `Notes that do not agree: ${notesText(outside)}.`;
  const melodyText = melodyShare === null ? null : `${Math.round(melodyShare * 100)}% of the melody is on its notes.`;
  return [chordText, melodyText].filter((text) => text !== null).join(" ") || "All notes agree.";
}
