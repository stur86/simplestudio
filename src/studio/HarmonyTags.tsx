// The tags of the harmony navigator with their colours, and the search with words and tags.

import type { JSX } from "react";
import { cssVariables } from "../editor/trackView.ts";
import { HARMONY_TAGS } from "../music/guides.ts";
import type { HarmonyTag } from "../music/guides.ts";
import { findHarmony } from "../music/harmonySearch.ts";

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

/** Properties of `HarmonyFilters`. */
export interface HarmonyFiltersProps {
  query: string;
  tags: readonly HarmonyTag[];
  onQuery: (query: string) => void;
  onTags: (tags: readonly HarmonyTag[]) => void;
}

/** Let the user look for words, a mood or a use. */
export function HarmonyFilters({ query, tags, onQuery, onTags }: HarmonyFiltersProps): JSX.Element {
  /** Tell if one more tag leaves no scale and no chord. */
  function isUseless(tag: HarmonyTag): boolean {
    const { scales, chords } = findHarmony({ query, tags: [...tags, tag] });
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
          onChange={(event) => onQuery(event.currentTarget.value)}
        />
        <button
          type="button"
          className="ss-button"
          disabled={query === "" && tags.length === 0}
          onClick={() => {
            onQuery("");
            onTags([]);
          }}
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
                onClick={() => onTags(isOn ? tags.filter((tag) => tag !== id) : [...tags, id])}
              >
                {tagName}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}
