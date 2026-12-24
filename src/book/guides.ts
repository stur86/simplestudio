// What the book says about each scale and chord, by id. The program calculates the notes; only
// the mood and the advice are written by hand. A test checks that no scale or chord is missing.

/** The advice for one scale or chord. */
export interface Guide {
  /** A few words, without a full stop. */
  readonly mood: string;
  /** When to use it: one or two sentences. */
  readonly use: string;
}

/** The advice for each scale. */
export const SCALE_GUIDES: Readonly<Record<string, Guide>> = {
  major: { mood: "Happy, bright, safe", use: "Towns, menus, victory. The first choice for anything cheerful." },
  minor: { mood: "Sad, serious, brave", use: "Adventure, battle, night. The first choice for anything with weight." },
  "harmonic-minor": { mood: "Dramatic, old, tense", use: "Castles, villains, boss fights. Minor with one raised note that pulls hard towards home." },
  "melodic-minor": { mood: "Smooth but uneasy", use: "Mystery and jazz. Interesting, but not a scale to start with." },
  blues: { mood: "Rough, relaxed, cool", use: "Bars, back streets, riffs. Try 7 chords below it: they clash a little, on purpose." },
  "major-pentatonic": { mood: "Open, simple, friendly", use: "Fields, folk tunes, first melodies. It's very hard to hit a bad note." },
  "minor-pentatonic": { mood: "Strong, simple", use: "Rock riffs and action. Another scale with almost no bad notes." },
  egyptian: { mood: "Open, neither happy nor sad", use: "Deserts and wide, empty places." },
  "man-gong": { mood: "Soft, thoughtful", use: "Calm places and old stories." },
  ritusen: { mood: "Light, floating", use: "Gardens and gentle travel." },
  hirajoshi: { mood: "Sad, delicate", use: "Snow, temples, quiet drama. Lovely on plucked instruments." },
  in: { mood: "Dark, still", use: "Night scenes and ghosts. Leave a lot of space." },
  insen: { mood: "Tense, empty", use: "Suspense and meditation." },
  iwato: { mood: "Unstable, strange", use: "Horror, in short doses. Hold a single low note below it instead of chords." },
  dorian: { mood: "Minor, but with hope", use: "Folk, exploration, funk. Good when plain minor is too gloomy." },
  phrygian: { mood: "Dark, threatening", use: "Lava, enemies, heavy riffs. The note just above home does the work." },
  lydian: { mood: "Dreamy, full of wonder", use: "Flight, space, magic. Major with one raised note that seems to float." },
  mixolydian: { mood: "Happy, but rough", use: "Taverns, rock, folk dances. Major with the polish taken off." },
  locrian: { mood: "Never at rest", use: "Horror and short effects. Even its home chord is unstable." },
};

/** The advice for each chord. */
export const CHORD_GUIDES: Readonly<Record<string, Guide>> = {
  major: { mood: "Bright, stable", use: "Everywhere. The usual home in a major scale." },
  minor: { mood: "Sad, serious", use: "Everywhere. The usual home in a minor scale." },
  diminished: { mood: "Tense, frightened", use: "For a moment, just before a stable chord." },
  augmented: { mood: "Strange, dreamlike", use: "For a moment, as a surprise." },
  sus2: { mood: "Open, calm", use: "In place of major or minor when you don't want to give the mood away." },
  sus4: { mood: "Waiting", use: "Just before the major chord on the same root, which releases it." },
  "dominant-7": { mood: "Wants to move on", use: "Just before the home chord, built 7 semitones above it. Also everywhere in blues." },
  "major-7": { mood: "Warm, dreamy", use: "Calm menus, love songs, jazz." },
  "minor-7": { mood: "Soft, relaxed", use: "In place of minor, for a gentler sound." },
  "half-diminished-7": { mood: "Uneasy, sad", use: "In minor, before the 7 chord that leads home." },
  "diminished-7": { mood: "High drama", use: "Danger, in the style of a silent film. Follow it with something stable." },
  "major-6": { mood: "Sweet, old-fashioned", use: "Cheerful endings and swing." },
  "minor-6": { mood: "Mysterious", use: "Detectives and spies." },
  "add-9": { mood: "Wide, shining", use: "In place of major, for a more modern sound." },
  power: { mood: "Strong, neutral", use: "Rock and action, and low notes, where fuller chords turn to mud." },
  octave: { mood: "The same note, but bigger", use: "To make a bass line or a melody stronger." },
};
