// Test helper: checks a song against the rules of a valid song.
//
// It calculates everything itself and does not use query.ts, so that an error there
// cannot hide an invalid song.
import { CHORD_GROUPS } from "../../src/music/chords.ts";
import { findScaleType } from "../../src/music/scales.ts";
import { expect } from "bun:test";
import { parseInstrument, serialiseInstrument } from "../../src/instruments/instrument.ts";
import {
  SECTION_COLOR_COUNT,
  SONG_LIMITS,
  TICKS_PER_BEAT,
  type Section,
  type Song,
  type SongNote,
} from "../../src/song/model.ts";

/** Fail the current test if the song breaks a rule. The failure lists each problem. */
export function expectValidSong(song: Song): void {
  expect(songProblems(song)).toEqual([]);
}

/** List each rule that the song breaks, in words. A valid song gives an empty list. */
export function songProblems(song: Song): string[] {
  return [
    ...settingProblems(song),
    ...idProblems(song),
    ...instrumentProblems(song),
    ...trackProblems(song),
    ...sectionProblems(song),
    ...placementProblems(song),
  ];
}

/** Freeze all levels, so that a function that changes its argument throws. */
export function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

/** Keep the messages whose condition is false. */
function failed(checks: [ok: boolean, message: string][]): string[] {
  return checks.filter(([ok]) => !ok).map(([, message]) => message);
}

function isNumberIn(value: number, min: number, max: number): boolean {
  return typeof value === "number" && value >= min && value <= max;
}

function isIntegerIn(value: number, min: number, max: number): boolean {
  return Number.isInteger(value) && value >= min && value <= max;
}

function settingProblems(song: Song): string[] {
  const { bars, instruments, tempo, tracks } = SONG_LIMITS;
  return failed([
    [song.version === 3, "the version is not 3"],
    [typeof song.title === "string", "the title is not a string"],
    [isNumberIn(song.tempo, tempo.min, tempo.max), `tempo ${song.tempo}`],
    [[2, 3, 4].includes(song.beatsPerBar), `beatsPerBar ${song.beatsPerBar}`],
    [isIntegerIn(song.bars, bars.min, bars.max), `bars ${song.bars}`],
    [song.tracks.length <= tracks.max, `${song.tracks.length} tracks`],
    [song.instruments.length <= instruments.max, `${song.instruments.length} instruments`],
  ]);
}

function idProblems(song: Song): string[] {
  const parts = song.sections.flatMap((section) => section.parts);
  const idsByKind = {
    instrument: song.instruments.map(({ id }) => id),
    track: song.tracks.map(({ id }) => id),
    section: song.sections.map(({ id }) => id),
    placement: song.placements.map(({ id }) => id),
    note: [...song.tracks, ...parts].flatMap(({ notes }) => notes.map(({ id }) => id)),
  };
  return Object.entries(idsByKind).flatMap(([kind, ids]) =>
    failed([
      [ids.every((id) => typeof id === "string" && id !== ""), `a ${kind} id is empty`],
      [new Set(ids).size === ids.length, `a ${kind} id is not unique: ${ids.join(", ")}`],
    ]),
  );
}

function instrumentProblems(song: Song): string[] {
  return song.instruments.flatMap((instrument) =>
    failed([
      [instrument.name !== "", `instrument ${instrument.id}: no name`],
      [isValidInstrument(instrument), `instrument ${instrument.id}: not valid`],
    ]),
  );
}

function trackProblems(song: Song): string[] {
  const { drumRows } = SONG_LIMITS;
  const barTicks = song.beatsPerBar * TICKS_PER_BEAT;
  return song.tracks.flatMap((track) => {
    const where = `track ${track.id}`;
    const covered = song.placements.flatMap(({ bar, sectionId }) => {
      const section = song.sections.find(({ id }) => id === sectionId);
      if (!section || !usesTrack(section, track.id)) return [];
      const from = bar * barTicks;
      return track.notes.filter(
        ({ start }) => start >= from && start < from + section.bars * barTicks,
      );
    });
    return [
      ...failed([
        [
          (track.rows ?? [track]).every((user) =>
            song.instruments.some(({ id }) => id === user.instrumentId),
          ),
          `${where}: unknown instrument`,
        ],
        [
          !track.rows || isIntegerIn(track.rows.length, drumRows.min, drumRows.max),
          `${where}: ${track.rows?.length} rows`,
        ],
        [
          (track.rows ?? []).every(({ pitch }) => isIntegerIn(pitch, 0, 127)),
          `${where}: a row has a wrong pitch`,
        ],
        [
          !track.rows || track.notes.every(({ pitch }) => pitch < track.rows.length),
          `${where}: a hit has no row`,
        ],
        [
          !track.scale ||
            (isIntegerIn(track.scale.root, 0, 11) && !!findScaleType(track.scale.type)),
          `${where}: a wrong scale`,
        ],
        [
          (track.overlays ?? []).every((id) =>
            song.tracks.some((other) => other.id === id && id !== track.id && !other.rows),
          ),
          `${where}: a wrong overlay`,
        ],
        [new Set(track.overlays).size === (track.overlays?.length ?? 0), `${where}: overlays repeat`],
        [track.overlays?.length !== 0, `${where}: an empty list of overlays`],
        [isNumberIn(track.volume, 0, 1), `${where}: volume ${track.volume}`],
        [typeof track.muted === "boolean", `${where}: muted is not a boolean`],
        [typeof track.solo === "boolean", `${where}: solo is not a boolean`],
      ]),
      ...noteProblems(track.notes, song.bars * barTicks, where),
      ...chordProblems(song, track, barTicks, where),
      ...covered.map(({ id }) => `${where}: free note ${id} starts inside a placement`),
    ];
  });
}

/** Check the chords and the rhythm of a track, also in its sections. */
function chordProblems(song: Song, track: Song["tracks"][number], barTicks: number, where: string) {
  const parts = song.sections.flatMap(({ bars, parts }) =>
    parts.filter(({ trackId }) => trackId === track.id).map((part) => ({ ...part, bars })),
  );
  if (!track.chords) {
    return failed([[parts.every(({ chords }) => chords === undefined), `${where}: chords in a section`]]);
  }
  const coveredBars = song.placements.flatMap(({ bar, sectionId }) => {
    const section = song.sections.find(({ id }) => id === sectionId);
    if (!section || !usesTrack(section, track.id)) return [];
    return Array.from({ length: section.bars }, (_, index) => bar + index);
  });
  const known = CHORD_GROUPS.flatMap(({ chords }) => chords);
  const lists = [{ chords: track.chords, notes: track.notes, bars: song.bars }, ...parts];
  return failed([
    [lists.every(({ notes }) => notes.length === 0), `${where}: a chord track has notes`],
    [lists.every(({ chords }) => chords !== undefined), `${where}: a section without chords`],
    [
      lists.every(({ chords = [], bars }) =>
        chords.every(({ bar, pitch, type }) => {
          const chord = known.find(({ id }) => id === type);
          return chord && isIntegerIn(bar, 0, bars - 1) && isIntegerIn(pitch, 0, 127 - Math.max(...chord.steps));
        }),
      ),
      `${where}: a wrong chord`,
    ],
    [lists.every(({ chords = [] }) => isRising(chords, (a, b) => a.bar - b.bar)), `${where}: chords not sorted`],
    [track.chords.every(({ bar }) => !coveredBars.includes(bar)), `${where}: a free chord inside a placement`],
    [["together", "up", "down"].includes(track.mode), `${where}: mode ${track.mode}`],
    [
      lists.every(({ chords = [] }) =>
        chords.every(({ rhythm }) =>
          rhythm.every(({ start, length, velocity }, index) => {
            const end = rhythm[index + 1]?.start ?? barTicks;
            return start >= 0 && length >= 1 && start + length <= end && isNumberIn(velocity, 0, 1);
          }),
        ),
      ),
      `${where}: a wrong rhythm`,
    ],
  ]);
}

function sectionProblems(song: Song): string[] {
  const trackIds = song.tracks.map(({ id }) => id);
  return song.sections.flatMap((section) => {
    const where = `section ${section.id}`;
    const order = section.parts.map((part) => trackIds.indexOf(part.trackId));
    const isPlaced = song.placements.some(({ sectionId }) => sectionId === section.id);
    const ticks = section.bars * song.beatsPerBar * TICKS_PER_BEAT;
    return [
      ...failed([
        [typeof section.name === "string" && section.name !== "", `${where}: no name`],
        [
          isIntegerIn(section.color, 0, SECTION_COLOR_COUNT - 1),
          `${where}: color ${section.color}`,
        ],
        [isIntegerIn(section.bars, 1, song.bars), `${where}: bars ${section.bars}`],
        [section.parts.length > 0, `${where}: no parts`],
        [isPlaced, `${where}: no placement`],
        [!order.includes(-1), `${where}: a part has an unknown track`],
        // Strictly rising also means that no track comes twice.
        [isRising(order, (a, b) => a - b), `${where}: the parts are not in track order`],
      ]),
      ...section.parts.flatMap((part) =>
        noteProblems(part.notes, ticks, `${where}, part ${part.trackId}`),
      ),
    ];
  });
}

function placementProblems(song: Song): string[] {
  const problems: string[] = [];
  /** Which placement has each bar of each track. */
  const owners = new Map<string, string>();
  for (const { id, sectionId, bar } of song.placements) {
    const section = song.sections.find((candidate) => candidate.id === sectionId);
    if (!section) {
      problems.push(`placement ${id}: unknown section ${sectionId}`);
      continue;
    }
    if (!isIntegerIn(bar, 0, song.bars - section.bars)) {
      problems.push(`placement ${id}: bar ${bar} is outside the song`);
      continue;
    }
    for (const { trackId } of section.parts) {
      for (let at = bar; at < bar + section.bars; at++) {
        const place = JSON.stringify([trackId, at]);
        const owner = owners.get(place);
        if (owner !== undefined) {
          problems.push(`placements ${owner} and ${id} overlap on ${trackId}, bar ${at}`);
        }
        owners.set(place, id);
      }
    }
  }
  if (!isRising(song.placements, (a, b) => a.bar - b.bar || compareText(a.id, b.id))) {
    problems.push("the placements are not sorted by bar, then id");
  }
  return problems;
}

/** Check the notes of one list; `end` is the length of the song or section in ticks. */
function noteProblems(notes: SongNote[], end: number, where: string): string[] {
  const problems = notes.flatMap((note) =>
    failed([
      [isIntegerIn(note.pitch, 0, 127), `${where}: note ${note.id}: pitch ${note.pitch}`],
      [isNumberIn(note.velocity, 0, 1), `${where}: note ${note.id}: velocity ${note.velocity}`],
      [isIntegerIn(note.start, 0, end - 1), `${where}: note ${note.id}: start ${note.start}`],
      [
        isIntegerIn(note.length, 1, end - note.start),
        `${where}: note ${note.id}: length ${note.length}`,
      ],
    ]),
  );
  const inOrder = isRising(
    notes,
    (a, b) => a.start - b.start || a.pitch - b.pitch || compareText(a.id, b.id),
  );
  return inOrder ? problems : [...problems, `${where}: the notes are not sorted`];
}

function usesTrack(section: Section, trackId: string): boolean {
  return section.parts.some((part) => part.trackId === trackId);
}

function isValidInstrument(instrument: Song["instruments"][number]): boolean {
  try {
    parseInstrument(serialiseInstrument(instrument));
    return true;
  } catch {
    return false;
  }
}

/** Tell if each item comes strictly after the item before it. */
function isRising<T>(items: T[], compare: (a: T, b: T) => number): boolean {
  return items.every((item, index) => index === 0 || compare(items[index - 1]!, item) < 0);
}

/** Compare by character code. */
function compareText(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}
