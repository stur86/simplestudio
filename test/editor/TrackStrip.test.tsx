// Tests TrackStrip: the notes and frames of one track in the visible bars.
import { afterEach, describe, expect, test } from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { trackName } from "../../src/editor/labels.ts";
import { TrackStrip, type TrackStripProps } from "../../src/editor/TrackStrip.tsx";
import { PRESETS } from "../../src/instruments/catalogue.ts";
import { applyCommand, createSong, type SongCommand } from "../../src/song/commands.ts";
import type { Song } from "../../src/song/model.ts";
import { deepFreeze } from "../song/songRules.ts";

afterEach(cleanup);

const PRESET = PRESETS[0]!.id;

/**
 * Make a frozen song of 8 bars of 96 ticks.
 *
 *   lead:  free notes around bar 1 (ticks 96 to 192)
 *   bass:  section A in bars 1 and 3, with the note s1 at the start of its second beat
 *   empty: no notes and no sections
 */
function makeSong(): Song {
  const note = (id: string, start: number, length: number, pitch: number) => ({
    id,
    start,
    length,
    pitch,
    velocity: 0.5,
  });
  const commands: SongCommand[] = [
    { type: "addTrack", trackId: "lead", presetId: PRESET },
    { type: "addTrack", trackId: "bass", presetId: PRESET },
    { type: "addTrack", trackId: "empty", presetId: PRESET },
    {
      type: "addNotes",
      trackId: "lead",
      notes: [
        note("ends-before", 72, 24, 60),
        note("sounds-into", 84, 24, 62),
        note("low", 120, 48, 40),
        note("high", 191, 24, 90),
        note("starts-after", 192, 24, 60),
      ],
    },
    { type: "addNotes", trackId: "bass", notes: [note("s1", 120, 24, 45)] },
    {
      type: "createSection",
      sectionId: "verse",
      placementId: "verse-1",
      trackIds: ["bass"],
      bar: 1,
      bars: 1,
    },
    { type: "placeSection", placementId: "verse-2", sectionId: "verse", bar: 3 },
  ];
  return deepFreeze(commands.reduce(applyCommand, createSong({ bars: 8 })));
}

const SONG = makeSong();

function setup(changes: Partial<TrackStripProps> = {}) {
  const frameClicks: string[] = [];
  const props: TrackStripProps = {
    song: SONG,
    trackId: "lead",
    range: { from: 0, to: 4 },
    onFrameClick: (id) => frameClicks.push(id),
    ...changes,
  };
  return { frameClicks, props, ...render(<TrackStrip {...props} />) };
}

const strip = () => screen.getByRole("group", { name: /^Track strip: / });
const notes = () => [...strip().querySelectorAll<HTMLElement>("[data-note-key]")];
const noteKeys = () => notes().map((element) => element.dataset.noteKey).sort();
const noteWithKey = (key: string) => notes().find((element) => element.dataset.noteKey === key)!;
const frameButtons = () => screen.queryAllByRole("button", { name: /^Section / });

/** The percentage in a CSS variable of an element, or of the nearest parent that has it. */
function percent(element: Element | null, name: string): number {
  for (let current = element; current instanceof HTMLElement; current = current.parentElement) {
    const value = current.style.getPropertyValue(name).trim();
    if (value) {
      expect(value).toEndWith("%");
      return parseFloat(value);
    }
  }
  throw new Error(`No ${name}`);
}

describe("TrackStrip notes", () => {
  test("is a group with the name of the track", () => {
    setup();
    const name = `Track strip: ${trackName(SONG.tracks[0]!)}`;
    expect(screen.getByRole("group", { name })).toBeDefined();
  });

  test("shows only the notes that sound in the range", () => {
    setup({ range: { from: 1, to: 2 } });
    expect(noteKeys()).toEqual(["high", "low", "sounds-into"]);
  });

  test("shows each copy of a section note at its place", () => {
    setup({ trackId: "bass" });
    expect(noteKeys()).toEqual(["s1@verse-1", "s1@verse-2"]);
    expect(percent(noteWithKey("s1@verse-2"), "--ss-x")).toBeCloseTo(81.25);
    expect(percent(noteWithKey("s1@verse-2"), "--ss-w")).toBeCloseTo(6.25);
  });

  test("puts higher notes nearer to the top", () => {
    setup();
    const y = (key: string) => parseFloat(noteWithKey(key).style.getPropertyValue("--ss-y"));
    expect(y("high")).toBeLessThan(y("low"));
  });

  test("hides the notes from assistive technology and has no parts to edit them", () => {
    setup();
    expect(notes()).toHaveLength(5);
    for (const element of notes()) {
      expect(element.closest('[aria-hidden="true"]')).not.toBeNull();
      expect(element.hasAttribute("aria-label")).toBe(false);
    }
    expect(strip().querySelectorAll("[data-resize]")).toHaveLength(0);
  });

  test("shows a track without notes", () => {
    setup({ trackId: "empty" });
    expect(noteKeys()).toEqual([]);
    expect(frameButtons()).toEqual([]);
  });

  test("marks the notes that will be replaced, and no other note", () => {
    const { props, rerender } = setup();
    const lowBefore = noteWithKey("low").outerHTML;
    const highBefore = noteWithKey("high").outerHTML;
    rerender(<TrackStrip {...props} markedNoteKeys={new Set(["low"])} />);
    expect(noteWithKey("low").outerHTML).not.toBe(lowBefore);
    expect(noteWithKey("high").outerHTML).toBe(highBefore);
  });

  test("shows the playhead", () => {
    setup({ playhead: <i data-testid="playhead" /> });
    expect(strip().contains(screen.getByTestId("playhead"))).toBe(true);
  });
});

describe("TrackStrip frames", () => {
  test("shows the frames of its track, at their bars", () => {
    setup({ trackId: "bass" });
    expect(frameButtons()).toHaveLength(2);
    const second = screen.getByRole("button", { name: "Section A, copy 2 of 2" });
    expect(percent(second, "--ss-x")).toBeCloseTo(75);
    expect(percent(second, "--ss-w")).toBeCloseTo(25);
  });

  test("shows only the frames in the range", () => {
    setup({ trackId: "bass", range: { from: 2, to: 4 } });
    expect(frameButtons()).toEqual([screen.getByRole("button", { name: "Section A, copy 2 of 2" })]);
  });

  test("reports a click on a frame button", () => {
    const { frameClicks } = setup({ trackId: "bass" });
    fireEvent.click(screen.getByRole("button", { name: "Section A, copy 2 of 2" }));
    expect(frameClicks).toEqual(["verse-2"]);
  });

  test("shows a preview and the placement that is being moved", () => {
    setup({
      trackId: "bass",
      preview: { sectionId: "verse", bar: 2, ignorePlacementId: "verse-1" },
    });
    const previews = strip().querySelectorAll(".is-preview");
    expect(previews).toHaveLength(1);
    expect(percent(previews[0]!, "--ss-x")).toBeCloseTo(50);
    const moving = strip().querySelectorAll(".is-moving");
    expect(moving).toHaveLength(1);
    expect(percent(moving[0]!, "--ss-x")).toBeCloseTo(25);
  });

  test("shows no preview on a track that the section does not use", () => {
    setup({ trackId: "lead", preview: { sectionId: "verse", bar: 2 } });
    expect(strip().querySelectorAll(".is-preview")).toHaveLength(0);
  });
});
