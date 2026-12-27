// The commands that put bars into the song, take them out or change their order, on all tracks.
//
// A copy of a section stays linked if all of its bars stay together. If a change cuts through a
// copy, its notes become free notes, so that no other copy changes.

import { checkFilledText, checkInteger, invalidData } from "./checks.ts";
import { SONG_LIMITS } from "./model.ts";
import type { BarChord, Placement, Section, SectionPart, Song, SongNote, Track } from "./model.ts";
import { sortChords } from "./chordCommands.ts";
import { uniqueName } from "./instrumentNames.ts";
import { cutNote, locateNotes, sortNotes } from "./noteLists.ts";
import { barTicks, highestPitch } from "./query.ts";
import { removeBracket } from "./sectionCommands.ts";

/** Some bars that stay together: from `from` up to, but not including, `to`. */
interface Run {
  from: number;
  to: number;
  /** Where the first of them goes. */
  at: number;
}

/** Add empty bars. The present bar `bar` and the ones after it go later. */
export function insertBars(song: Song, bar: number, bars: number): Song {
  checkInteger(bar, 0, song.bars, "place of the new bars");
  checkInteger(bars, 1, SONG_LIMITS.bars.max, "number of new bars");
  const runs = [
    { from: 0, to: bar, at: 0 },
    { from: bar, to: song.bars, at: bar + bars },
  ];
  return arrange(song, runs, song.bars + bars);
}

/** Take bars out of the song, with all that is in them. */
export function removeBars(song: Song, bar: number, bars: number): Song {
  checkRange(song, bar, bars);
  if (bars === song.bars) throw invalidData("A song must keep at least one bar.");
  const runs = [
    { from: 0, to: bar, at: 0 },
    { from: bar + bars, to: song.bars, at: bar },
  ];
  return arrange(song, runs, song.bars - bars);
}

/** Move bars to another place. `toBar` is the place of the first one after the move. */
export function moveBars(song: Song, bar: number, bars: number, toBar: number): Song {
  checkRange(song, bar, bars);
  checkInteger(toBar, 0, song.bars - bars, "new place of the bars");
  if (toBar === bar) return song;
  const end = bar + bars;
  // The move is the same as an exchange with the bars that it goes past.
  const runs =
    toBar > bar
      ? [
          { from: 0, to: bar, at: 0 },
          { from: end, to: toBar + bars, at: bar },
          { from: bar, to: end, at: toBar },
          { from: toBar + bars, to: song.bars, at: toBar + bars },
        ]
      : [
          { from: 0, to: toBar, at: 0 },
          { from: bar, to: end, at: toBar },
          { from: toBar, to: bar, at: toBar + bars },
          { from: end, to: song.bars, at: end },
        ];
  return arrange(song, runs, song.bars);
}

/** Give a song of only some bars, for `pasteBars`. */
export function copyOfBars(song: Song, bar: number, bars: number): Song {
  checkRange(song, bar, bars);
  return arrange(song, [{ from: bar, to: bar + bars, at: 0 }], bars);
}

/**
 * Put copied bars into the song at the bar `bar`. With `replace` they go over the bars that are
 * there, and the song becomes longer if they do not fit. Without it, those bars go later. A section
 * that the song still has gets linked copies; another one comes back as a new section. What was on
 * a track that is not there now is left out.
 *
 * @param clip - From `copyOfBars`.
 * @param id - A new id. The ids of all new parts start with it.
 */
export function pasteBars(song: Song, bar: number, clip: Song, id: string, replace: boolean): Song {
  checkFilledText(id, "id of the new bars");
  if (clip.beatsPerBar !== song.beatsPerBar) {
    throw invalidData(`The copied bars have ${clip.beatsPerBar} beats, but the bars of this song have ${song.beatsPerBar}.`);
  }
  checkInteger(bar, 0, song.bars, "place of the new bars");
  const next = replace ? Math.min(song.bars, bar + clip.bars) : bar;
  const runs = [
    { from: 0, to: bar, at: 0 },
    { from: next, to: song.bars, at: bar + clip.bars },
  ];
  const opened = arrange(song, runs, song.bars - (next - bar) + clip.bars);
  let count = 0;
  const newId = () => `${id}~${++count}`;
  const offset = bar * barTicks(song);

  const sections = [...opened.sections];
  /** The id in the song for each section of the clip. */
  const sectionIds = new Map<string, string>();
  for (const section of clip.sections) {
    // The new bars can cut or replace the last copy of a section, which then is gone too.
    const isPresent = opened.sections.some((other) => other.id === section.id);
    const pasted = isPresent ? section : newSection(section, opened, sections, newId);
    if (!pasted) continue;
    if (!isPresent) sections.push(pasted);
    sectionIds.set(section.id, pasted.id);
  }
  const placements = clip.placements.flatMap((placement): Placement[] => {
    const sectionId = sectionIds.get(placement.sectionId);
    return sectionId === undefined ? [] : [{ id: newId(), sectionId, bar: placement.bar + bar }];
  });
  const tracks = opened.tracks.map((track): Track => {
    const copied = clip.tracks.find((other) => other.id === track.id);
    const content = copied && fittingContent(copied, track, newId);
    if (!content) return track;
    if (track.chords) {
      const chords = (content.chords ?? []).map((chord) => ({ ...chord, bar: chord.bar + bar }));
      return { ...track, chords: sortChords([...track.chords, ...chords]) };
    }
    const notes = content.notes.map((note) => ({ ...note, start: note.start + offset }));
    return { ...track, notes: sortNotes([...track.notes, ...notes]) };
  });

  const usedIds = new Set([...locateNotes(opened).keys(), ...[...opened.sections, ...opened.placements].map((part) => part.id)]);
  for (let used = 1; used <= count; used++) {
    if (usedIds.has(`${id}~${used}`)) throw invalidData("The id of the new bars is already in use.");
  }
  return { ...opened, tracks, sections, placements: sortPlacements([...opened.placements, ...placements]) };
}

/**
 * Find where some bars go with one step. They go past at least one bar, and past all of a copy of
 * a section, so that the step does not cut it.
 *
 * @returns The bar for `moveBars`; null if there is no place in this direction.
 */
export function nextPlaceOfBars(song: Song, bar: number, bars: number, direction: -1 | 1): number | null {
  const isInside = (edge: number) => spansOf(song).some(({ from, to }) => edge > from && edge < to);
  let edge = direction > 0 ? bar + bars + 1 : bar - 1;
  while (edge >= 0 && edge <= song.bars && isInside(edge)) edge += direction;
  if (edge < 0 || edge > song.bars) return null;
  return direction > 0 ? edge - bars : edge;
}

/** Make sure that some bars are in the song. */
function checkRange(song: Song, bar: number, bars: number): void {
  checkInteger(bar, 0, song.bars - 1, "first bar");
  checkInteger(bars, 1, song.bars - bar, "number of bars");
}

/** List the bars of each copy of a section. */
function spansOf(song: Song): { id: string; from: number; to: number }[] {
  const lengths = new Map(song.sections.map(({ id, bars }) => [id, bars]));
  return song.placements.map(({ id, sectionId, bar }) => ({ id, from: bar, to: bar + (lengths.get(sectionId) ?? 0) }));
}

/** Make a song of `bars` bars from runs of the present ones. Bars that are in no run go away. */
function arrange(song: Song, runs: readonly Run[], bars: number): Song {
  checkInteger(bars, SONG_LIMITS.bars.min, SONG_LIMITS.bars.max, "number of bars");
  const edges = runs.flatMap(({ from, to }) => [from, to]);
  const cut = spansOf(song).filter(({ from, to }) => edges.some((edge) => edge > from && edge < to));
  const free = cut.reduce((result, { id }) => removeBracket(result, id), song);

  const ticks = barTicks(song);
  const runOf = (bar: number) => runs.find(({ from, to }) => bar >= from && bar < to);
  /** Move something by the bar where it starts. Nothing if this bar goes away. */
  const movedBar = <Item extends { bar: number }>(item: Item): Item[] => {
    const run = runOf(item.bar);
    return run ? [{ ...item, bar: item.bar - run.from + run.at }] : [];
  };
  /** Move a note. It ends with its run, because other music follows there. */
  const movedNote = (note: SongNote): SongNote[] => {
    const run = runOf(Math.floor(note.start / ticks));
    if (!run) return [];
    const { start, ...rest } = cutNote(note, run.to * ticks);
    return [{ ...rest, start: start + (run.at - run.from) * ticks }];
  };

  const placements = sortPlacements(free.placements.flatMap(movedBar));
  const usedIds = new Set(placements.map(({ sectionId }) => sectionId));
  return {
    ...free,
    bars,
    tracks: free.tracks.map((track): Track =>
      track.chords
        ? { ...track, chords: sortChords(track.chords.flatMap(movedBar)) }
        : { ...track, notes: sortNotes(track.notes.flatMap(movedNote)) },
    ),
    sections: free.sections.filter(({ id }) => usedIds.has(id)),
    placements,
  };
}

/** Make a section that the song does not have. Null if the song has none of its tracks. */
function newSection(
  section: Section,
  song: Song,
  others: readonly Section[],
  newId: () => string,
): Section | null {
  const parts = song.tracks.flatMap((track): SectionPart[] => {
    const part = section.parts.find(({ trackId }) => trackId === track.id);
    const content = part && fittingContent(part, track, newId);
    return content ? [{ trackId: track.id, ...content }] : [];
  });
  if (parts.length === 0) return null;
  return { ...section, id: newId(), name: uniqueName(section.name, others.map(({ name }) => name)), parts };
}

/** Copy the content of a track or a part, with new ids. Null if the track cannot have it now. */
function fittingContent(
  { notes, chords }: { notes: SongNote[]; chords?: BarChord[] },
  track: Track,
  newId: () => string,
): Pick<SectionPart, "notes" | "chords"> | null {
  if ((chords === undefined) !== (track.chords === undefined)) return null;
  if (chords) return { notes: [], chords };
  // A drum track can have fewer rows now.
  const fitting = notes.filter(({ pitch }) => pitch <= highestPitch(track));
  return { notes: sortNotes(fitting.map((note) => ({ ...note, id: newId() }))) };
}

/** Sort placements in place by bar and id. */
function sortPlacements(placements: Placement[]): Placement[] {
  return placements.sort((a, b) => a.bar - b.bar || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
