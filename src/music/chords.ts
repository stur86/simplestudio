// The chords that the user can add with one click.

/** One kind of chord. */
export interface Chord {
  readonly id: string;
  readonly name: string;
  /** Semitones above the root, from 0 up. */
  readonly steps: readonly number[];
}

/** A group of chords in a list. */
export interface ChordGroup {
  readonly name: string;
  readonly chords: readonly Chord[];
}

/** The choice that adds only the clicked note. */
export const SINGLE_NOTE: Chord = { id: "single", name: "Single note", steps: [0] };

/** All chords, in the order of the list on the screen. */
export const CHORD_GROUPS: readonly ChordGroup[] = [
  {
    name: "Three notes",
    chords: [
      { id: "major", name: "Major", steps: [0, 4, 7] },
      { id: "minor", name: "Minor", steps: [0, 3, 7] },
      { id: "diminished", name: "Diminished", steps: [0, 3, 6] },
      { id: "augmented", name: "Augmented", steps: [0, 4, 8] },
      { id: "sus2", name: "Sus 2", steps: [0, 2, 7] },
      { id: "sus4", name: "Sus 4", steps: [0, 5, 7] },
    ],
  },
  {
    name: "Four notes",
    chords: [
      { id: "dominant-7", name: "7", steps: [0, 4, 7, 10] },
      { id: "major-7", name: "Major 7", steps: [0, 4, 7, 11] },
      { id: "minor-7", name: "Minor 7", steps: [0, 3, 7, 10] },
      { id: "half-diminished-7", name: "Minor 7♭5", steps: [0, 3, 6, 10] },
      { id: "diminished-7", name: "Diminished 7", steps: [0, 3, 6, 9] },
      { id: "major-6", name: "Major 6", steps: [0, 4, 7, 9] },
      { id: "minor-6", name: "Minor 6", steps: [0, 3, 7, 9] },
      { id: "add-9", name: "Add 9", steps: [0, 4, 7, 14] },
    ],
  },
  {
    name: "Two notes",
    chords: [
      { id: "power", name: "Power (5th)", steps: [0, 7] },
      { id: "octave", name: "Octave", steps: [0, 12] },
    ],
  },
];

/** Find a chord by its id. An unknown id gives the single note. */
export function getChord(id: string): Chord {
  const chords = CHORD_GROUPS.flatMap((group) => group.chords);
  return chords.find((chord) => chord.id === id) ?? SINGLE_NOTE;
}
