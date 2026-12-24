// Chord progressions to start from, by the numbers of their chords in the scale.

import type { TrackScale } from "../song/model.ts";
import { chordsOfScale, chordSource, homeChord, scaleTypeOf } from "./harmony.ts";
import type { KeyChord } from "./harmony.ts";

/** A progression that works in several scales. */
export interface ProgressionIdea {
  readonly id: string;
  /** The mood, for the list on the screen. */
  readonly name: string;
  /** What it is good for, for the reference page. */
  readonly use: string;
  /** The scale of the example on the reference page. */
  readonly example: "major" | "minor" | "dorian" | "phrygian" | "lydian" | "mixolydian" | "locrian";
  /** The place of each chord in the scale: 0 is home. One chord for each bar. */
  readonly degrees: readonly number[];
}

/** All progressions, for minor scales, for major scales, and for the modes. */
export const PROGRESSIONS: readonly ProgressionIdea[] = [
  { id: "adventure", name: "Adventure", example: "minor", degrees: [0, 5, 2, 6], use: "The all-rounder of game music: serious, but moving forward. It's the progression of the example song in this book." },
  { id: "march", name: "Heroic march", example: "minor", degrees: [0, 6, 5, 6], use: "Battles and big landscapes. It climbs back to the home chord in even steps." },
  { id: "night", name: "Lonely night", example: "minor", degrees: [0, 3, 0, 4], use: "Quiet and inward. Good for slow tempos and few instruments." },
  { id: "farewell", name: "Farewell", example: "minor", degrees: [0, 5, 3, 4], use: "Sad scenes and endings. The last chord leans hard towards home." },
  { id: "descent", name: "Going down", example: "minor", degrees: [0, 6, 5, 4], use: "Stairs, storms and bad news. The bass walks down one note at a time." },
  { id: "uplifting", name: "Uplifting", example: "major", degrees: [0, 4, 5, 3], use: "Hundreds of pop songs. Bright, with a touch of longing in the third bar." },
  { id: "sunny", name: "Sunny town", example: "major", degrees: [0, 3, 0, 4], use: "Shops, villages and menus. As simple and friendly as it gets." },
  { id: "nostalgic", name: "Nostalgic", example: "major", degrees: [0, 5, 3, 4], use: "Old love songs, memories, credits." },
  { id: "journey", name: "Setting off", example: "major", degrees: [0, 3, 5, 4], use: "The start of a trip. It keeps moving, and arrives only when it repeats." },
  { id: "folk", name: "Folk road", example: "dorian", degrees: [0, 3, 0, 3], use: "Walking, exploring, playing a groove. Minor, but not sad." },
  { id: "tavern", name: "Tavern", example: "mixolydian", degrees: [0, 6, 3, 0], use: "Rock and folk dances. Cheerful with rough edges." },
  { id: "wonder", name: "Wonder", example: "lydian", degrees: [0, 1, 0, 1], use: "Flying, space and magic. It floats between two chords and never quite lands." },
  { id: "threat", name: "Threat", example: "phrygian", degrees: [0, 1, 0, 1], use: "Enemies and lava. The second chord sits just above home and presses down on it." },
  { id: "dread", name: "Dread", example: "locrian", degrees: [0, 1, 0, 1], use: "Horror. Home itself is an unstable chord, so there's nowhere to rest." },
];

/** Write out the chords of a progression in a scale. */
export function chordsOfIdea({ degrees }: ProgressionIdea, scale: TrackScale): KeyChord[] {
  const chords = chordsOfScale(scale);
  return degrees.map((degree) => chords[degree]!);
}

/** Tell if a chord is one that most listeners hear as unstable. */
export function isTense({ chord }: KeyChord): boolean {
  return chord.id === "diminished" || chord.id === "augmented";
}

/** Give the progressions that sound as their names say in a scale, the most typical first. */
export function progressionsFor(scale: TrackScale): ProgressionIdea[] {
  const source = chordSource(scaleTypeOf(scale));
  const family = homeChord(source)?.id;
  const ofScale = PROGRESSIONS.filter(({ example }) => example === source.id);
  const ofFamily = PROGRESSIONS.filter(
    (idea) =>
      idea.example === family &&
      !ofScale.includes(idea) &&
      !chordsOfIdea(idea, scale).some(isTense),
  );
  return [...ofScale, ...ofFamily];
}
