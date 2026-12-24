// Changes of sections and their copies, for an agent.

import type { Song } from "../song/model.ts";
import type { Edit } from "./edit.ts";
import { findCopy, findSection, findTrack, shortId } from "./ids.ts";
import { barRange } from "./positions.ts";
import type { ToolArgs } from "./tools.ts";

/** Make a section from some bars. */
export function createSection(
  song: Song,
  args: ToolArgs<"create_section">,
  newId: () => string,
): Edit {
  const { from, to } = barRange(song, args);
  const sectionId = newId();
  const placementId = newId();
  const trackIds = args.tracks.map((track) => findTrack(song, track).id);
  const range = { trackIds, bar: from, bars: to - from, name: args.name };
  return {
    commands: [{ type: "createSection", sectionId, placementId, ...range }],
    answer: (changed) => ({
      section: shortId(sectionId),
      name: findSection(changed, sectionId).name,
      copy: shortId(placementId),
    }),
    text: "made a section",
  };
}

/** Add a linked copy. */
export function placeSection(
  song: Song,
  args: ToolArgs<"place_section">,
  newId: () => string,
): Edit {
  const { bar, replace } = args;
  const { id: sectionId, name } = findSection(song, args.section);
  const placementId = newId();
  return {
    commands: [{ type: "placeSection", placementId, sectionId, bar: bar - 1, replace }],
    answer: () => ({ copy: shortId(placementId) }),
    text: `copied section ${name} to bar ${bar}`,
  };
}

/** Move a copy. */
export function moveSection(song: Song, args: ToolArgs<"move_section">): Edit {
  const { bar, replace } = args;
  const { id: placementId } = findCopy(song, args.copy);
  return {
    commands: [{ type: "movePlacement", placementId, bar: bar - 1, replace }],
    answer: () => ({}),
    text: `moved a section to bar ${bar}`,
  };
}

/** Remove a copy, with or without its notes. */
export function removeSection(song: Song, args: ToolArgs<"remove_section">): Edit {
  const { id: placementId } = findCopy(song, args.copy);
  const type = args.keep_notes ? "removeBracket" : "removePlacement";
  return {
    commands: [{ type, placementId }],
    answer: () => ({}),
    text: args.keep_notes ? "removed a section and kept its notes" : "removed a section",
  };
}

/** Rename a section. */
export function renameSection(song: Song, args: ToolArgs<"rename_section">): Edit {
  const { id: sectionId, name: oldName } = findSection(song, args.section);
  return {
    commands: [{ type: "renameSection", sectionId, name: args.name }],
    answer: () => ({}),
    text: `renamed section ${oldName} to ${args.name}`,
  };
}

/** Give a copy its own section. */
export function makeSectionIndependent(
  song: Song,
  args: ToolArgs<"make_section_independent">,
  newId: () => string,
): Edit {
  const { id: placementId } = findCopy(song, args.copy);
  const sectionId = newId();
  return {
    commands: [{ type: "makeIndependent", placementId, sectionId }],
    answer: (changed) => ({
      section: shortId(sectionId),
      name: findSection(changed, sectionId).name,
    }),
    text: "made a section independent",
  };
}
