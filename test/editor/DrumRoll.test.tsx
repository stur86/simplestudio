// Tests PianoRoll with a drum track: the names in place of the keys, and hits with the pointer.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import type { NoteRef } from "../../src/editor/edits.ts";
import { PianoRoll } from "../../src/editor/PianoRoll.tsx";
import { createInstrument } from "../../src/instruments/instrument.ts";
import { applyCommand, createSong, type SongCommand } from "../../src/song/commands.ts";
import type { Song } from "../../src/song/model.ts";
import { flattenSong } from "../../src/song/query.ts";
import { createSongStore } from "../../src/song/store.ts";
import { expectValidSong } from "../song/songRules.ts";

const ROW_HEIGHT = 20;
const ROWS = ["kick", "snare", "tom"];
/** Four bars of 96 ticks: 1 pixel for each tick. */
const SURFACE = { left: 100, top: 50, width: 384 };

const SONG = [
  ...ROWS.map(
    (id): SongCommand => ({ type: "addInstrument", instrument: createInstrument(id, id) }),
  ),
  {
    type: "addDrumTrack",
    trackId: "drums",
    rows: ROWS.map((instrumentId) => ({ instrumentId, pitch: 40 })),
  } satisfies SongCommand,
  {
    type: "addNotes",
    trackId: "drums",
    notes: [{ id: "old", pitch: 1, start: 24, length: 6, velocity: 0.5 }],
  } satisfies SongCommand,
].reduce<Song>(applyCommand, createSong({ bars: 4 }));

/** SONG with linked copies of a section of one bar in bars 2 and 3. */
const LINKED = (
  [
    {
      type: "createSection",
      sectionId: "s",
      placementId: "p1",
      trackIds: ["drums"],
      bar: 2,
      bars: 1,
    },
    { type: "placeSection", placementId: "p2", sectionId: "s", bar: 3 },
  ] satisfies SongCommand[]
).reduce<Song>(applyCommand, SONG);

beforeEach(() => {
  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    if (this.getAttribute("data-testid") !== "roll-surface") {
      return Element.prototype.getBoundingClientRect.call(this);
    }
    return new DOMRect(SURFACE.left, SURFACE.top, SURFACE.width, ROWS.length * ROW_HEIGHT);
  };
});

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(HTMLElement.prototype, "getBoundingClientRect");
});

/** Show the drum track with a grid of 1/16 (6 ticks) and record the previews. */
function setUp(initial = SONG) {
  const store = createSongStore(initial);
  const previews: number[] = [];
  let count = 0;

  function Harness() {
    const [song, setSong] = useState(initial);
    const [selection, setSelection] = useState<readonly NoteRef[]>([]);
    return (
      <PianoRoll
        song={song}
        trackId="drums"
        range={{ from: 0, to: 4 }}
        grid="1/16"
        tool="draw"
        rowHeight={ROW_HEIGHT}
        selection={selection}
        onSelect={setSelection}
        onPreviewNote={(pitch) => previews.push(pitch)}
        onEdit={(commands, gesture) => {
          store.dispatch(commands, { gesture });
          setSong(store.getSong());
        }}
        newId={() => `new-${++count}`}
      />
    );
  }
  render(<Harness />);

  /** All hits of a row, as start ticks. */
  const hits = (row: number) =>
    flattenSong(store.getSong())
      .filter(({ pitch }) => pitch === row)
      .map(({ start }) => start);
  return { store, previews, hits };
}

const at = (tick: number, row: number) => ({
  button: 0,
  pointerId: 1,
  clientX: SURFACE.left + tick,
  clientY: SURFACE.top + (ROWS.length - row - 0.5) * ROW_HEIGHT,
});
const surface = () => screen.getByTestId("roll-surface");

/** Drag over the surface through these points. */
function drag(...points: [tick: number, row: number][]): void {
  const [first, ...rest] = points.map(([tick, row]) => at(tick, row));
  fireEvent.pointerDown(surface(), first);
  for (const point of rest) fireEvent.pointerMove(surface(), point);
  fireEvent.pointerUp(surface(), rest.at(-1) ?? first);
}

describe("PianoRoll with a drum track", () => {
  test("shows the names of the drums, the highest row first, and a press plays one", () => {
    const { previews } = setUp();
    const buttons = ["Tom", "Snare", "Kick"].map((name) => screen.getByText(name));
    expect(buttons[0]!.compareDocumentPosition(buttons[2]!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    fireEvent.pointerDown(buttons[0]!, { button: 0 });
    expect(previews).toEqual([2]);
    expect(screen.getByLabelText(/^Snare, bar 1/)).toBeTruthy();
  });

  test("a click adds one hit on the grid step, and right click deletes it", () => {
    const { store, hits, previews } = setUp();
    drag([14, 0]);
    expect(hits(0)).toEqual([12]);
    expect(store.getSong().tracks[0]!.notes[0]).toMatchObject({ pitch: 0, length: 6 });
    expect(previews).toEqual([0]);
    fireEvent.pointerDown(screen.getByLabelText(/^Kick, bar 1/), { ...at(14, 0), button: 2 });
    expect(hits(0)).toEqual([]);
  });

  test("a drag adds a hit on each step of the first row, in one undo step", () => {
    const { store, hits } = setUp();
    drag([1, 0], [10, 0], [27, 2]);
    expect(hits(0)).toEqual([0, 6, 12, 18, 24]);
    expect(hits(2)).toEqual([]);
    expectValidSong(store.getSong());
    store.undo();
    expect(store.getSong()).toEqual(SONG);
  });

  test("a drag to the left works, and a drag back takes hits away", () => {
    const { hits } = setUp();
    drag([50, 2], [30, 2], [1, 2], [38, 2]);
    expect(hits(2)).toEqual([36, 42, 48]);
  });

  test("a step that has a hit does not get another one", () => {
    const { hits } = setUp();
    drag([13, 1], [37, 1]);
    expect(hits(1)).toEqual([12, 18, 24, 30, 36]);
  });

  test("a drag over linked copies stores each hit one time", () => {
    const { store, hits } = setUp(LINKED);
    drag([276, 0], [300, 0]);
    // Bar 2 begins at 192 and bar 3 at 288.
    expect(hits(0)).toEqual([192, 198, 204, 276, 282, 288, 294, 300, 372, 378]);
    expect(store.getSong().sections[0]!.parts[0]!.notes).toHaveLength(5);
    expectValidSong(store.getSong());
  });

  test("a hit cannot move above the top row, and has no handle for its length", () => {
    const { hits } = setUp();
    fireEvent.pointerDown(screen.getByLabelText(/^Snare, bar 1/), at(26, 1));
    fireEvent.pointerMove(surface(), { ...at(26, 2), clientY: SURFACE.top - 200 });
    fireEvent.pointerUp(surface(), at(26, 2));
    expect(hits(2)).toEqual([24]);
    expect(document.querySelector(".ss-note-resize")).toBeNull();
  });
});
