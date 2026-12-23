// Selects the presets to show in a list.

import { CATEGORIES, PRESETS } from "./catalogue.ts";
import type { Category, Preset } from "./model.ts";

/** One category with the presets to show in it. Never empty. */
export interface PresetGroup {
  category: Category;
  presets: Preset[];
}

/**
 * List presets by category, in catalogue order. Categories without a match are
 * absent.
 *
 * @param query - Words separated by white space, in upper or lower case. Every
 *   word must be a part of the preset's name, category name or one keyword. A
 *   blank query matches all.
 * @param allowed - Ids of the presets that may be listed. Omitted means all, an
 *   empty list means none, and unknown ids are ignored.
 */
export function groupPresets(query = "", allowed?: readonly string[]): PresetGroup[] {
  const words = splitWords(query);
  const allowedIds = allowed && new Set(allowed);

  return CATEGORIES.map((category) => ({
    category,
    presets: PRESETS.filter(
      (preset) =>
        preset.category === category.id &&
        (!allowedIds || allowedIds.has(preset.id)) &&
        matchesWords(preset, category, words),
    ),
  })).filter((group) => group.presets.length > 0);
}

/** Split a query into lower-case words. A blank query gives no words. */
function splitWords(query: string): string[] {
  return query.toLowerCase().split(/\s+/).filter((word) => word !== "");
}

/** Tell if every word is a part of the preset's name, category name or one keyword. */
function matchesWords(preset: Preset, category: Category, words: readonly string[]): boolean {
  // The fields stay separate, so that a word cannot match across two of them.
  const fields = [preset.name, category.name, ...preset.keywords].map((field) => field.toLowerCase());
  return words.every((word) => fields.some((field) => field.includes(word)));
}
