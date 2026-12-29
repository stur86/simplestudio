// Finds kinds of scales and chords by words and by tags, for the harmony navigator.

import { matchesWords, splitWords } from "../words.ts";
import { CHORDS } from "./chordFinder.ts";
import { CHORD_GUIDES, HARMONY_TAGS, SCALE_GUIDES } from "./guides.ts";
import type { Guide, HarmonyTag } from "./guides.ts";
import { SCALE_GROUPS } from "./scales.ts";

/** What the user looks for. */
export interface HarmonyFilter {
  /** Words separated by white space. Each must be in the name, mood, use or a tag. */
  readonly query: string;
  /** A result has all of these. */
  readonly tags: readonly HarmonyTag[];
  /** A chord has one of these numbers of notes. Empty for any. No effect on scales. */
  readonly sizes: readonly number[];
}

/** The numbers of notes that chords can have, from low to high. */
export const CHORD_SIZES: readonly number[] = [...new Set(CHORDS.map(({ steps }) => steps.length))].sort();

/** The ids of the kinds of scales and chords that match. */
export interface HarmonyMatches {
  readonly scales: ReadonlySet<string>;
  readonly chords: ReadonlySet<string>;
}

/** Find the kinds of scales and chords that match the words and all tags. */
export function findHarmony({ query, tags, sizes }: HarmonyFilter): HarmonyMatches {
  const words = splitWords(query);
  /** Tell if one kind of scale or chord matches. */
  function isMatch(name: string, guide: Guide | undefined): boolean {
    if (!guide) return words.length === 0 && tags.length === 0;
    const tagNames = HARMONY_TAGS.filter(({ id }) => guide.tags.includes(id)).map((tag) => tag.name);
    return (
      tags.every((tag) => guide.tags.includes(tag)) &&
      matchesWords([name, guide.mood, guide.use, ...tagNames], words)
    );
  }
  const scales = SCALE_GROUPS.flatMap((group) => group.scales);
  return {
    scales: new Set(scales.filter(({ id, name }) => isMatch(name, SCALE_GUIDES[id])).map(({ id }) => id)),
    chords: new Set(
      CHORDS.filter(
        ({ id, name, steps }) =>
          (sizes.length === 0 || sizes.includes(steps.length)) && isMatch(name, CHORD_GUIDES[id]),
      ).map(({ id }) => id),
    ),
  };
}
