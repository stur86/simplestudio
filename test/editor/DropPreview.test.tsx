// Tests the frame that shows what a drag of a section would do, and its text.
import { afterEach, describe, expect, test } from "bun:test";
import { cleanup, render } from "@testing-library/react";
import { DropPreview, dropLabel, type DropPreviewProps } from "../../src/editor/DropPreview.tsx";
import type { SectionDrop } from "../../src/editor/sectionDrag.ts";
import { applyCommand, createSong } from "../../src/song/commands.ts";
import { trackWith } from "../song/build.ts";
import { deepFreeze } from "../song/songRules.ts";

/** 12 bars with the tracks "lead", "bass" and "drums". */
const SONG = deepFreeze(
  [...trackWith("lead", "kick"), ...trackWith("bass", "snare"), ...trackWith("drums", "tom")].reduce(
    applyCommand,
    createSong({ bars: 12 }),
  ),
);

/** A new section in bars 3 and 4 of the lead and the bass. */
const DROP: SectionDrop = {
  mode: "create",
  bar: 3,
  bars: 2,
  trackIds: ["lead", "bass"],
  sectionId: null,
  placementId: null,
  problem: null,
  covered: [],
  coveredChords: [],
};

afterEach(cleanup);

/** Render the preview over the lead with bars 2 to 5 visible, and give its element. */
function show(props: Partial<DropPreviewProps> = {}): HTMLElement | null {
  const { container } = render(
    <DropPreview
      drop={DROP}
      song={SONG}
      trackId="lead"
      range={{ from: 2, to: 6 }}
      showLabel={false}
      {...props}
    />,
  );
  return container.querySelector<HTMLElement>(".ss-drop-preview");
}

describe("dropLabel", () => {
  test.each([
    ["New section, 1 bar", { mode: "create", bars: 1 }],
    ["New section, 2 bars", { mode: "create", bars: 2 }],
    ["Move", { mode: "move" }],
    ["Linked copy", { mode: "link" }],
    ["Independent copy", { mode: "independent" }],
  ] satisfies [string, Partial<SectionDrop>][])("says '%s', and if there is no space", (label, change) => {
    const drop = { ...DROP, ...change };
    expect(dropLabel(drop)).toBe(label);
    expect(dropLabel({ ...drop, problem: "overlap" })).toBe(`${label}: no space here`);
    expect(dropLabel({ ...drop, problem: "outside-song" })).toBe(`${label}: no space here`);
  });
});

describe("DropPreview", () => {
  test.each(["lead", "bass"])("shows a hidden-from-readers frame at the bars of the drop on %s", (trackId) => {
    const frame = show({ trackId })!;
    expect(frame).not.toBeNull();
    expect(frame.getAttribute("aria-hidden")).toBe("true");
    expect(parseFloat(frame.style.getPropertyValue("--ss-x"))).toBeCloseTo(25);
    expect(parseFloat(frame.style.getPropertyValue("--ss-w"))).toBeCloseTo(50);
  });

  test("shows nothing on a track that the drop does not touch", () => {
    expect(show({ trackId: "drums" })).toBeNull();
  });

  test.each([
    ["ends where the range begins", { from: 5, to: 9 }, false],
    ["has its last bar in the range", { from: 4, to: 8 }, true],
    ["has its first bar in the range", { from: 0, to: 4 }, true],
    ["begins where the range ends", { from: 0, to: 3 }, false],
  ])("a drop that %s", (_, range, isShown) => {
    expect(show({ range }) !== null).toBe(isShown);
  });

  test("has the class is-refused only if there is a problem", () => {
    expect(show()!.classList.contains("is-refused")).toBe(false);
    cleanup();
    expect(show({ drop: { ...DROP, problem: "overlap" } })!.classList.contains("is-refused")).toBe(true);
  });

  test("shows the text only with showLabel", () => {
    expect(show()!.textContent).toBe("");
    cleanup();
    expect(show({ showLabel: true })!.textContent).toBe("New section, 2 bars");
  });
});
