// Tests SectionPanel: mark a section, and rename, copy, move, separate and remove a placement.
import { afterEach, describe, expect, test } from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState, useSyncExternalStore } from "react";
import { trackName } from "../../src/editor/labels.ts";
import type { FramePreview } from "../../src/editor/PianoRoll.tsx";
import { SectionPanel, type SectionPanelProps } from "../../src/editor/SectionPanel.tsx";
import { PRESETS } from "../../src/instruments/catalogue.ts";
import { applyCommand, createSong, type SongCommand } from "../../src/song/commands.ts";
import type { Song } from "../../src/song/model.ts";
import { createSongStore } from "../../src/song/store.ts";
import { deepFreeze } from "../song/songRules.ts";
import { trackWith } from "../song/build.ts";

afterEach(cleanup);

const BAR = 96;
const LINKED_TEXT = "A change in one copy changes all copies";
const LOCKED_TEXT = "This section has a locked track";
const OVERLAP_TEXT = "There is already a section here";
const OUTSIDE_TEXT = "This does not fit in the song";

/** Make a frozen song with the tracks lead, bass and pad. */
function makeSong(bars: number, commands: SongCommand[]): Song {
  const tracks = ["lead", "bass", "pad"].flatMap(
    (trackId, index) => trackWith(trackId, PRESETS[index]!.id),
  );
  return deepFreeze([...tracks, ...commands].reduce(applyCommand, createSong({ bars })));
}

/** Make a command that adds one short note at the start of each bar. */
function addNotes(trackId: string, bars: number[]): SongCommand {
  const notes = bars.map((bar) => ({
    id: `${trackId}-${bar}`,
    pitch: 60,
    start: bar * BAR,
    length: 24,
    velocity: 0.5,
  }));
  return { type: "addNotes", trackId, notes };
}

/** Make a command that creates a section with the id "verse", 2 bars long. */
function createVerse(bar: number, trackIds = ["lead"]): SongCommand {
  return { type: "createSection", sectionId: "verse", placementId: "verse-1", trackIds, bar, bars: 2 };
}

/**
 * 12 bars, counted from 0:
 *
 *   lead: section A ("verse") in bars 2-3 and 6-7; free notes in bars 4 and 5
 *   bass: section B ("chorus") in bar 0; a free note in bar 4
 *   pad:  empty
 */
const SONG = makeSong(12, [
  addNotes("lead", [2, 4, 5]),
  addNotes("bass", [4]),
  createVerse(2),
  { type: "placeSection", placementId: "verse-2", sectionId: "verse", bar: 6 },
  {
    type: "createSection",
    sectionId: "chorus",
    placementId: "chorus-1",
    trackIds: ["bass"],
    bar: 0,
    bars: 1,
  },
]);

type SetupOptions = Partial<
  Pick<SectionPanelProps, "song" | "range" | "selectedTrackId" | "placementId" | "lockedTrackIds">
>;

/** Render the panel with a real song store, so that commands change the song. */
function setup(options: SetupOptions = {}) {
  const { song = SONG, range = { from: 8, to: 10 }, selectedTrackId = "lead" } = options;
  const store = createSongStore(song);
  const commands: SongCommand[] = [];
  const previews: (FramePreview | null)[] = [];
  const selections: (string | null)[] = [];
  const ids: string[] = [];

  function Harness({ lockedTrackIds }: { lockedTrackIds?: readonly string[] }) {
    const current = useSyncExternalStore(store.subscribe, store.getSong);
    const [placementId, setPlacementId] = useState(options.placementId ?? null);
    return (
      <SectionPanel
        song={current}
        range={range}
        selectedTrackId={selectedTrackId}
        placementId={placementId}
        lockedTrackIds={lockedTrackIds}
        onCommand={(command) => {
          commands.push(command);
          store.dispatch(command);
        }}
        onPreview={(preview) => previews.push(preview)}
        onSelectPlacement={(id) => {
          selections.push(id);
          setPlacementId(id);
        }}
        newId={() => {
          ids.push(`new-${ids.length + 1}`);
          return ids.at(-1)!;
        }}
      />
    );
  }

  const view = render(<Harness lockedTrackIds={options.lockedTrackIds} />);
  return {
    store,
    commands,
    previews,
    selections,
    ids,
    text: () => view.container.textContent ?? "",
    lock: (lockedTrackIds: string[]) => view.rerender(<Harness lockedTrackIds={lockedTrackIds} />),
  };
}

function button(name: string): HTMLButtonElement {
  return screen.getByRole<HTMLButtonElement>("button", { name });
}

function click(name: string): void {
  fireEvent.click(button(name));
}

function field(label: string): HTMLInputElement {
  return screen.getByLabelText<HTMLInputElement>(label);
}

/** Type a value and leave the field, as a user does. */
function fill(label: string, value: string): void {
  fireEvent.change(field(label), { target: { value } });
  fireEvent.blur(field(label));
}

function nameOf(trackId: string): string {
  return trackName(SONG, SONG.tracks.find(({ id }) => id === trackId)!);
}

function checkbox(trackId: string): HTMLInputElement {
  return screen.getByRole<HTMLInputElement>("checkbox", { name: nameOf(trackId) });
}

/** Tell which tracks have a tick. */
function checkedTracks(): string[] {
  return SONG.tracks.map(({ id }) => id).filter((id) => checkbox(id).checked);
}

describe("SectionPanel without a selected placement", () => {
  test("shows only the button that opens the form", () => {
    setup();
    expect(button("Mark section").type).toBe("button");
    expect(screen.queryByLabelText("From bar")).toBeNull();
    expect(screen.queryByLabelText("Section name")).toBeNull();
  });

  test("the form starts with the visible range and the selected track", () => {
    setup({ range: { from: 8, to: 11 }, selectedTrackId: "bass" });
    click("Mark section");
    expect(field("From bar").type).toBe("number");
    expect(field("To bar").type).toBe("number");
    expect(field("From bar").value).toBe("9");
    expect(field("To bar").value).toBe("11");
    expect(checkedTracks()).toEqual(["bass"]);
    expect(button("Create section").disabled).toBe(false);
  });

  test("creates the section from the form and selects its placement", () => {
    const { commands, selections, ids, text } = setup();
    click("Mark section");
    fill("From bar", "10");
    fill("To bar", "12");
    fireEvent.click(checkbox("pad"));
    click("Create section");

    expect(commands).toHaveLength(1);
    const command = commands[0]!;
    if (command.type !== "createSection") throw new Error(`Unexpected ${command.type}`);
    expect(command).toMatchObject({ bar: 9, bars: 3 });
    expect([...command.trackIds].sort()).toEqual(["lead", "pad"]);
    expect(command.sectionId).not.toBe(command.placementId);
    expect(ids).toContain(command.sectionId);
    expect(ids).toContain(command.placementId);
    expect(selections).toEqual([command.placementId]);
    expect(text()).toContain("Section C, copy 1 of 1");
  });

  test("Cancel closes the form and changes nothing", () => {
    const { commands, selections } = setup();
    click("Mark section");
    click("Cancel");
    expect(screen.queryByLabelText("From bar")).toBeNull();
    expect(button("Mark section")).toBeDefined();
    expect(commands).toEqual([]);
    expect(selections).toEqual([]);
  });

  test.each<[string, () => void]>([
    ["no track is chosen", () => fireEvent.click(checkbox("lead"))],
    ["the first bar is before the song", () => fill("From bar", "0")],
    ["the last bar is after the song", () => fill("To bar", "13")],
    ["the last bar is before the first bar", () => fill("To bar", "8")],
    ["it would meet another section", () => fill("From bar", "8")],
  ])("Create section is disabled, with a reason, if %s", (_name, change) => {
    const { text } = setup();
    click("Mark section");
    expect(button("Create section").disabled).toBe(false);
    const textBefore = text();
    change();
    expect(button("Create section").disabled).toBe(true);
    // The contract does not give the words, only that there is a text.
    expect(text()).not.toBe(textBefore);
  });

  test("without a selected track, no track is chosen and Create section is disabled", () => {
    setup({ selectedTrackId: null });
    click("Mark section");
    expect(checkedTracks()).toEqual([]);
    expect(button("Create section").disabled).toBe(true);
  });

  test("a section on a track that is not chosen does not matter", () => {
    setup({ range: { from: 2, to: 4 }, selectedTrackId: "pad" });
    click("Mark section");
    expect(button("Create section").disabled).toBe(false);
    fireEvent.click(checkbox("lead"));
    expect(button("Create section").disabled).toBe(true);
  });

  test("does not offer a locked track, also if it is the selected track", () => {
    setup({ lockedTrackIds: ["lead"] });
    click("Mark section");
    expect(screen.queryByRole("checkbox", { name: nameOf("lead") })).toBeNull();
    expect(screen.getAllByRole("checkbox")).toHaveLength(2);
    expect(button("Create section").disabled).toBe(true);
  });
});

describe("SectionPanel with a selected placement", () => {
  test("tells which copy it is and that the copies are linked", () => {
    const { text } = setup({ placementId: "verse-2" });
    expect(text()).toContain("Section A, copy 2 of 2");
    expect(text()).toContain(LINKED_TEXT);
    expect(screen.queryByRole("button", { name: "Mark section" })).toBeNull();
  });

  test("does not speak of other copies if there is only one", () => {
    const { text } = setup({ placementId: "chorus-1" });
    expect(text()).toContain("Section B, copy 1 of 1");
    expect(text()).not.toContain(LINKED_TEXT);
  });

  test.each<[string, (input: HTMLElement) => void]>([
    ["Enter", (input) => fireEvent.keyDown(input, { key: "Enter" })],
    ["blur", (input) => fireEvent.blur(input)],
  ])("sends a new section name on %s", (_name, finish) => {
    const { commands, text } = setup({ placementId: "verse-1" });
    const input = field("Section name");
    expect(input.value).toBe("A");
    fireEvent.change(input, { target: { value: "Verse" } });
    expect(commands).toEqual([]);
    finish(input);
    expect(commands).toEqual([{ type: "renameSection", sectionId: "verse", name: "Verse" }]);
    expect(text()).toContain("Section Verse, copy 1 of 2");
  });

  test("an empty section name returns to the old name", () => {
    const { commands } = setup({ placementId: "verse-1" });
    fill("Section name", "");
    expect(commands).toEqual([]);
    expect(field("Section name").value).toBe("A");
  });

  test("Make independent gives the copy a section with a new id", () => {
    const { commands, ids, text } = setup({ placementId: "verse-2" });
    click("Make independent");
    expect(ids).toHaveLength(1);
    expect(commands).toEqual([
      { type: "makeIndependent", placementId: "verse-2", sectionId: ids[0]! },
    ]);
    expect(text()).toContain("Section C, copy 1 of 1");
  });

  test("Make independent is disabled if there is only one copy", () => {
    setup({ placementId: "chorus-1" });
    expect(button("Make independent").disabled).toBe(true);
    expect(button("Move").disabled).toBe(false);
  });

  test.each([
    ["Remove bracket", "removeBracket"],
    ["Delete copy", "removePlacement"],
  ] as const)("%s sends %s, and then no placement is selected", (name, type) => {
    const { commands } = setup({ placementId: "verse-1" });
    click(name);
    expect(commands).toEqual([{ type, placementId: "verse-1" }]);
    expect(button("Mark section")).toBeDefined();
  });

  test("Close ends the selection and changes nothing", () => {
    const { commands, selections } = setup({ placementId: "verse-1" });
    click("Close");
    expect(selections).toEqual([null]);
    expect(commands).toEqual([]);
    expect(button("Mark section")).toBeDefined();
  });
});

describe("SectionPanel form Place a copy", () => {
  test("starts at the next free bar after this placement and previews it", () => {
    const { previews } = setup({ placementId: "verse-1" });
    click("Place a copy");
    // Bars 4 and 5 have free notes and bar 6 has a section.
    expect(field("At bar").value).toBe("9");
    expect(previews.at(-1)).toEqual({ sectionId: "verse", bar: 8 });
  });

  test("starts at a free bar from the start of the song if there is none after it", () => {
    setup({ song: makeSong(5, [createVerse(3)]), placementId: "verse-1" });
    click("Place a copy");
    expect(field("At bar").value).toBe("1");
  });

  test("prefers a bar with notes after this placement to an empty bar before it", () => {
    const song = makeSong(6, [addNotes("lead", [4]), createVerse(2)]);
    setup({ song, placementId: "verse-1" });
    click("Place a copy");
    expect(field("At bar").value).toBe("5");
    expect(button("Replace and place")).toBeDefined();
  });

  test("places the copy, selects it and closes the form", () => {
    const { commands, previews, selections, ids, text } = setup({ placementId: "verse-1" });
    click("Place a copy");
    fill("At bar", "11");
    expect(previews.at(-1)).toEqual({ sectionId: "verse", bar: 10 });
    expect(text()).not.toContain("This replaces");
    click("Place");

    expect(ids).toHaveLength(1);
    const placementId = ids[0]!;
    expect(commands).toHaveLength(1);
    expect(commands[0]).toMatchObject({ type: "placeSection", placementId, sectionId: "verse", bar: 10 });
    expect(selections).toEqual([placementId]);
    expect(text()).toContain("Section A, copy 3 of 3");
    expect(screen.queryByLabelText("At bar")).toBeNull();
    expect(previews.at(-1)).toBeNull();
  });

  test("tells how many notes it replaces, and replaces them after the user confirms", () => {
    const { commands, store, text } = setup({ placementId: "verse-1" });
    click("Place a copy");
    fill("At bar", "5");
    // The note of the bass in this bar is not on a track of the section.
    expect(text()).toContain("This replaces 2 notes");
    expect(screen.queryByRole("button", { name: "Place" })).toBeNull();
    click("Replace and place");
    expect(commands).toHaveLength(1);
    expect(commands[0]).toMatchObject({ type: "placeSection", bar: 4, replace: true });
    expect(store.getSong().tracks[0]!.notes).toEqual([]);
    expect(text()).toContain("Section A, copy 2 of 3");
  });

  test.each([
    ["4", OVERLAP_TEXT],
    ["12", OUTSIDE_TEXT],
    ["0", OUTSIDE_TEXT],
  ])("at bar %s it is disabled with the text %p", (bar, reason) => {
    const { text } = setup({ placementId: "verse-1" });
    click("Place a copy");
    expect(text()).not.toContain(reason);
    fill("At bar", bar);
    expect(text()).toContain(reason);
    expect(button("Place").disabled).toBe(true);
  });
});

describe("SectionPanel form Move", () => {
  test("starts at the present bar and previews the move of this placement", () => {
    const { previews } = setup({ placementId: "verse-2" });
    click("Move");
    expect(field("At bar").value).toBe("7");
    expect(previews.at(-1)).toEqual({
      sectionId: "verse",
      bar: 6,
      ignorePlacementId: "verse-2",
    });
  });

  test("moves the placement, keeps it selected and closes the form", () => {
    const { commands, previews, text } = setup({ placementId: "verse-2" });
    click("Move");
    // Bar 8 on the screen is inside the placement itself, which is not in the way.
    fill("At bar", "8");
    expect(previews.at(-1)).toEqual({
      sectionId: "verse",
      bar: 7,
      ignorePlacementId: "verse-2",
    });
    click("Move here");
    expect(commands).toHaveLength(1);
    expect(commands[0]).toMatchObject({ type: "movePlacement", placementId: "verse-2", bar: 7 });
    expect(text()).toContain("Section A, copy 2 of 2");
    expect(screen.queryByLabelText("At bar")).toBeNull();
    expect(previews.at(-1)).toBeNull();
  });

  test("replaces covered notes after the user confirms", () => {
    const { commands, store, text } = setup({ placementId: "verse-2" });
    click("Move");
    fill("At bar", "5");
    expect(text()).toContain("This replaces 2 notes");
    expect(screen.queryByRole("button", { name: "Move here" })).toBeNull();
    click("Replace and move");
    expect(commands).toHaveLength(1);
    expect(commands[0]).toMatchObject({ type: "movePlacement", bar: 4, replace: true });
    expect(store.getSong().tracks[0]!.notes).toEqual([]);
  });

  test.each([
    ["3", OVERLAP_TEXT],
    ["12", OUTSIDE_TEXT],
  ])("at bar %s it is disabled with the text %p", (bar, reason) => {
    const { text } = setup({ placementId: "verse-2" });
    click("Move");
    fill("At bar", bar);
    expect(text()).toContain(reason);
    expect(button("Move here").disabled).toBe(true);
  });

  test("Close also ends the preview of an open form", () => {
    const { previews } = setup({ placementId: "verse-2" });
    click("Move");
    expect(previews.at(-1)).not.toBeNull();
    click("Close");
    expect(previews.at(-1)).toBeNull();
  });
});

describe("SectionPanel with locked tracks", () => {
  const CHANGING = ["Place a copy", "Move", "Make independent", "Remove bracket", "Delete copy"];
  /** Section A on lead and bass, with 2 copies. */
  const WIDE_SONG = makeSong(8, [
    createVerse(0, ["lead", "bass"]),
    { type: "placeSection", placementId: "verse-2", sectionId: "verse", bar: 4 },
  ]);

  test("one locked track of the section disables all changing buttons, with a text", () => {
    const { text } = setup({ song: WIDE_SONG, placementId: "verse-1", lockedTrackIds: ["bass"] });
    expect(CHANGING.filter((name) => !button(name).disabled)).toEqual([]);
    expect(button("Close").disabled).toBe(false);
    expect(text()).toContain(LOCKED_TEXT);
  });

  test("a locked track that the section does not use does not matter", () => {
    const { text } = setup({ song: WIDE_SONG, placementId: "verse-1", lockedTrackIds: ["pad"] });
    expect(CHANGING.filter((name) => button(name).disabled)).toEqual([]);
    expect(text()).not.toContain(LOCKED_TEXT);
  });

  test("an open form cannot change a section that becomes locked", () => {
    const { lock } = setup({ song: WIDE_SONG, placementId: "verse-1" });
    click("Place a copy");
    expect(button("Place").disabled).toBe(false);
    lock(["lead"]);
    // The form can close or stay, but it must not offer the change.
    const confirm = screen.queryByRole<HTMLButtonElement>("button", { name: "Place" });
    expect(confirm?.disabled ?? true).toBe(true);
  });
});
