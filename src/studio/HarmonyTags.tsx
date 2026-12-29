// The tags of the harmony navigator with their colours, and all filters.

import type { JSX } from "react";
import { cssVariables } from "../editor/trackView.ts";
import { HARMONY_TAGS } from "../music/guides.ts";
import type { HarmonyTag } from "../music/guides.ts";
import { CHORD_SIZES, findHarmony } from "../music/harmonySearch.ts";
import type { HarmonyFilter } from "../music/harmonySearch.ts";

/** The kinds of tags, with their names on the screen. */
const TAG_KINDS = [
  { kind: "mood", name: "Mood" },
  { kind: "use", name: "Good for" },
] as const;

/** The colour of each tag, as a hue in degrees. */
const TAG_HUES: Readonly<Record<HarmonyTag, number>> = {
  bright: 90,
  calm: 200,
  dreamy: 320,
  strong: 45,
  sad: 250,
  dark: 285,
  tense: 20,
  strange: 170,
  town: 70,
  exploring: 185,
  nature: 145,
  battle: 25,
  night: 270,
  mystery: 305,
  horror: 5,
  magic: 335,
  folk: 115,
  rock: 45,
  jazz: 235,
  leading: 160,
};

/** The class and the colour of a tag. */
function tagLook(id: HarmonyTag, kind: "mood" | "use") {
  return {
    className: kind === "use" ? "ss-harmony-tag is-use" : "ss-harmony-tag",
    style: cssVariables({ "--ss-hue": String(TAG_HUES[id]) }),
  };
}

/** Show the tags of one scale or chord. */
export function TagLine({ tags }: { tags: readonly HarmonyTag[] }): JSX.Element {
  return (
    <span className="ss-harmony-tags">
      {HARMONY_TAGS.filter(({ id }) => tags.includes(id)).map(({ id, name, kind }) => (
        <span key={id} {...tagLook(id, kind)}>
          {name}
        </span>
      ))}
    </span>
  );
}

/** The filter that shows all. */
export const NO_FILTER: HarmonyFilter = { query: "", tags: [], sizes: [] };

/** Properties of `HarmonyFilters`. */
export interface HarmonyFiltersProps {
  filter: HarmonyFilter;
  onChange: (filter: HarmonyFilter) => void;
}

/** Add an entry to a list, or remove it. */
function toggled<T>(list: readonly T[], entry: T): T[] {
  return list.includes(entry) ? list.filter((other) => other !== entry) : [...list, entry];
}

/** Let the user look for words, a mood, a use or a number of notes. */
export function HarmonyFilters({ filter, onChange }: HarmonyFiltersProps): JSX.Element {
  const { query, tags, sizes } = filter;

  /** Tell if one more tag leaves no scale and no chord. */
  function isUseless(tag: HarmonyTag): boolean {
    const { scales, chords } = findHarmony({ ...filter, tags: [...tags, tag] });
    return scales.size + chords.size === 0;
  }

  return (
    <div className="ss-harmony-filters">
      <div className="ss-harmony-search">
        <input
          type="search"
          className="ss-field-input"
          aria-label="Search scales and chords"
          placeholder="Name, mood or use"
          value={query}
          onChange={(event) => onChange({ ...filter, query: event.currentTarget.value })}
        />
        <button
          type="button"
          className="ss-button"
          disabled={query === "" && tags.length === 0 && sizes.length === 0}
          onClick={() => onChange(NO_FILTER)}
        >
          Clear filters
        </button>
      </div>
      {TAG_KINDS.map(({ kind, name }) => (
        <div key={kind} className="ss-harmony-tags" role="group" aria-label={name}>
          <span className="ss-harmony-tags-name">{name}</span>
          {HARMONY_TAGS.filter((tag) => tag.kind === kind).map(({ id, name: tagName }) => {
            const isOn = tags.includes(id);
            return (
              <button
                key={id}
                type="button"
                {...tagLook(id, kind)}
                aria-pressed={isOn}
                disabled={!isOn && isUseless(id)}
                onClick={() => onChange({ ...filter, tags: toggled(tags, id) })}
              >
                {tagName}
              </button>
            );
          })}
        </div>
      ))}
      <div className="ss-harmony-tags" role="group" aria-label="Notes in a chord">
        <span className="ss-harmony-tags-name">Chords</span>
        {CHORD_SIZES.map((size) => {
          const isOn = sizes.includes(size);
          return (
            <button
              key={size}
              type="button"
              className="ss-harmony-tag is-size"
              title={`Show the chords with ${size} notes`}
              aria-pressed={isOn}
              disabled={!isOn && findHarmony({ ...filter, sizes: [size] }).chords.size === 0}
              onClick={() => onChange({ ...filter, sizes: toggled(sizes, size) })}
            >
              {size} notes
            </button>
          );
        })}
      </div>
    </div>
  );
}
