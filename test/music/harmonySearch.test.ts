// Tests the search for scales and chords by words and tags, and that the tags are complete.
import { expect, test } from "bun:test";
import { CHORD_GUIDES, HARMONY_TAGS, SCALE_GUIDES } from "../../src/music/guides.ts";
import { findHarmony } from "../../src/music/harmonySearch.ts";

const guides = Object.entries({ ...SCALE_GUIDES, ...CHORD_GUIDES });

test("without words and tags, all match, except the octave", () => {
  const { scales, chords } = findHarmony({ query: " ", tags: [] });
  expect(scales.size).toBe(Object.keys(SCALE_GUIDES).length);
  expect(chords.size).toBe(Object.keys(CHORD_GUIDES).length - 1);
  expect(chords.has("octave")).toBe(false);
});

test("a word can be in the name, the mood, the use or a tag", () => {
  expect([...findHarmony({ query: "DORIAN", tags: [] }).scales]).toEqual(["dorian"]);
  expect([...findHarmony({ query: "float", tags: [] }).scales]).toEqual(["ritusen", "lydian"]);
  expect([...findHarmony({ query: "lava", tags: [] }).scales]).toEqual(["phrygian"]);
  expect(findHarmony({ query: "horror", tags: [] }).chords.has("diminished")).toBe(true);
});

test("a result has all tags and all words", () => {
  const { scales, chords } = findHarmony({ query: "", tags: ["bright", "dreamy"] });
  expect([...scales]).toEqual(["ritusen", "lydian"]);
  expect([...chords]).toEqual(["add-9"]);
  expect([...findHarmony({ query: "space", tags: ["bright", "dreamy"] }).scales]).toEqual(["lydian"]);
});

test("each scale and chord has a mood and a use, and no tag is there two times", () => {
  for (const [id, { tags }] of guides) {
    const kinds = HARMONY_TAGS.filter((tag) => tags.includes(tag.id)).map(({ kind }) => kind);
    expect(kinds, id).toContain("mood");
    expect(kinds, id).toContain("use");
    expect(new Set(tags).size, id).toBe(tags.length);
  }
});

test("each tag is in use", () => {
  for (const { id } of HARMONY_TAGS) {
    const { scales, chords } = findHarmony({ query: "", tags: [id] });
    expect(scales.size + chords.size, id).toBeGreaterThan(0);
  }
});
