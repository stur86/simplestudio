// Selection of a preset from a long list: search, category index and
// sections that open and close.

import { useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, JSX, RefObject } from "react";
import { PRESETS } from "../instruments/catalogue.ts";
import type { Category, CategoryId, Preset } from "../instruments/model.ts";
import { groupPresets } from "../instruments/search.ts";
import type { PresetGroup } from "../instruments/search.ts";

/** Properties of `InstrumentPicker`. */
export interface InstrumentPickerProps {
  /** Id of the selected preset. The parent owns this. */
  selected: string;
  /** Called for every click on a preset, also on the selected one. */
  onSelect: (presetId: string) => void;
  /** Ids of the presets to offer. Omitted means all. */
  allowed?: readonly string[];
}

/** With this number of presets or fewer, search and index are not useful. */
const SHORT_LIST_LIMIT = 8;

/** Give a category's colour to the style sheet. */
function categoryStyle(category: Category): CSSProperties {
  // The React types do not know custom CSS properties.
  return { "--ss-category": category.color } as CSSProperties;
}

/** Count the presets in all groups. */
function countPresets(groups: readonly PresetGroup[]): number {
  return groups.reduce((total, group) => total + group.presets.length, 0);
}

/** The open sections, and the operations on them. */
interface OpenSections {
  openIds: ReadonlySet<CategoryId>;
  open: (id: CategoryId) => void;
  toggle: (id: CategoryId) => void;
}

/** Add the category of a preset to the open sections. An unknown preset adds nothing. */
function withSectionOf(presetId: string, openIds: ReadonlySet<CategoryId>): ReadonlySet<CategoryId> {
  const preset = PRESETS.find((candidate) => candidate.id === presetId);
  return preset ? new Set([...openIds, preset.category]) : openIds;
}

/** Remember which sections are open. The section of a newly selected preset opens. */
function useOpenSections(selected: string): OpenSections {
  const [openIds, setOpenIds] = useState(() => withSectionOf(selected, new Set()));
  const [lastSelected, setLastSelected] = useState(selected);

  // Set during render, not in an effect, so that the closed section is never painted.
  if (selected !== lastSelected) {
    setLastSelected(selected);
    setOpenIds(withSectionOf(selected, openIds));
  }

  return {
    openIds,
    open: (id) => setOpenIds((current) => new Set([...current, id])),
    toggle: (id) =>
      setOpenIds((current) => {
        const next = new Set(current);
        if (!next.delete(id)) next.add(id);
        return next;
      }),
  };
}

/** Move the list, and only the list, until the section is at its top. */
function scrollToSection(list: HTMLElement, id: CategoryId): void {
  const section = list.querySelector(`[data-category="${id}"]`);
  if (!section) return;
  // Not scrollIntoView: that also scrolls the page around the applet.
  const listTop = list.getBoundingClientRect().top + list.clientTop;
  list.scrollTop += section.getBoundingClientRect().top - listTop;
}

/** Supply the ref for the list, and a function that scrolls it after the next render. */
function useSectionScroll(): {
  listRef: RefObject<HTMLDivElement | null>;
  requestScroll: (id: CategoryId) => void;
} {
  const listRef = useRef<HTMLDivElement>(null);
  // An object, so that a second request for the same section also has an effect.
  const [request, setRequest] = useState<{ id: CategoryId } | null>(null);

  // The section has its position and full height only after it has opened.
  useLayoutEffect(() => {
    if (request && listRef.current) scrollToSection(listRef.current, request.id);
  }, [request]);

  return { listRef, requestScroll: (id) => setRequest({ id }) };
}

/** The field for the search text. */
function SearchField(props: { query: string; onChange: (query: string) => void }): JSX.Element {
  return (
    <input
      className="ss-picker-search"
      type="search"
      aria-label="Search instruments"
      placeholder="Search instruments"
      value={props.query}
      onChange={(event) => props.onChange(event.currentTarget.value)}
    />
  );
}

/** One button for each category, to go to its section. */
function CategoryIndex(props: {
  categories: readonly Category[];
  onPick: (id: CategoryId) => void;
}): JSX.Element {
  return (
    <nav className="ss-picker-index" aria-label="Categories">
      {props.categories.map((category) => (
        <button
          key={category.id}
          type="button"
          className="ss-picker-index-button"
          style={categoryStyle(category)}
          onClick={() => props.onPick(category.id)}
        >
          {category.name}
        </button>
      ))}
    </nav>
  );
}

/** The name and count of a section. Without `onToggle` it is plain text. */
function SectionHeader(props: {
  group: PresetGroup;
  isOpen: boolean;
  onToggle?: () => void;
}): JSX.Element {
  const { group, isOpen, onToggle } = props;
  const text = `${group.category.name} (${group.presets.length})`;
  const style = categoryStyle(group.category);

  if (!onToggle) {
    return (
      <div className="ss-picker-header is-plain" style={style}>
        {text}
      </div>
    );
  }
  return (
    <button
      type="button"
      className={isOpen ? "ss-picker-header is-open" : "ss-picker-header"}
      style={style}
      aria-expanded={isOpen}
      onClick={onToggle}
    >
      {text}
    </button>
  );
}

/** The button that selects one preset. */
function PresetButton(props: {
  preset: Preset;
  isSelected: boolean;
  onSelect: (presetId: string) => void;
}): JSX.Element {
  const { preset, isSelected, onSelect } = props;
  return (
    <button
      type="button"
      className={isSelected ? "ss-picker-preset is-selected" : "ss-picker-preset"}
      aria-pressed={isSelected}
      onClick={() => onSelect(preset.id)}
    >
      {preset.name}
    </button>
  );
}

/** One category: its header and, when open, its presets. */
function Section(props: {
  group: PresetGroup;
  isOpen: boolean;
  onToggle?: () => void;
  selected: string;
  onSelect: (presetId: string) => void;
}): JSX.Element {
  const { group, isOpen, onToggle, selected, onSelect } = props;
  return (
    <div className="ss-picker-section" data-category={group.category.id}>
      <SectionHeader group={group} isOpen={isOpen} onToggle={onToggle} />
      {isOpen && (
        <div className="ss-picker-presets" style={categoryStyle(group.category)}>
          {group.presets.map((preset) => (
            <PresetButton
              key={preset.id}
              preset={preset}
              isSelected={preset.id === selected}
              onSelect={onSelect}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Let the user find and select a preset. With 8 or fewer presets it is a plain
 * list, without search and index.
 */
export function InstrumentPicker(props: InstrumentPickerProps): JSX.Element {
  const { selected, onSelect, allowed } = props;
  const [query, setQuery] = useState("");
  const { openIds, open, toggle } = useOpenSections(selected);
  const { listRef, requestScroll } = useSectionScroll();

  const allGroups = groupPresets("", allowed);
  const isShort = countPresets(allGroups) <= SHORT_LIST_LIMIT;
  // `allowed` can become short during a search, and then the field is not there to clear it.
  const isSearching = !isShort && query.trim() !== "";
  const shownGroups = isSearching ? groupPresets(query, allowed) : allGroups;

  /** Show a category from the index, also when the search hides it. */
  function goToCategory(id: CategoryId): void {
    setQuery("");
    open(id);
    requestScroll(id);
  }

  /** Open or close a section. A search keeps all sections open. */
  function handleToggle(id: CategoryId): void {
    if (!isSearching) toggle(id);
  }

  return (
    <div className="ss-picker">
      {!isShort && <SearchField query={query} onChange={setQuery} />}
      {!isShort && (
        <CategoryIndex categories={allGroups.map((group) => group.category)} onPick={goToCategory} />
      )}
      <div className="ss-picker-list" ref={listRef}>
        {shownGroups.map((group) => (
          <Section
            key={group.category.id}
            group={group}
            isOpen={isShort || isSearching || openIds.has(group.category.id)}
            onToggle={isShort ? undefined : () => handleToggle(group.category.id)}
            selected={selected}
            onSelect={onSelect}
          />
        ))}
        {shownGroups.length === 0 && <p className="ss-picker-empty">No instruments found</p>}
      </div>
    </div>
  );
}
