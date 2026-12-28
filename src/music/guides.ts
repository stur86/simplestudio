// What the book and the harmony navigator say about each scale and chord, by id. The program
// calculates the notes; only the mood, the advice and the tags are written by hand. A test
// checks that no scale or chord is missing.

/** The tags of scales and chords, in the order on the screen. */
export const HARMONY_TAGS = [
  { id: "bright", name: "Bright", kind: "mood" },
  { id: "calm", name: "Calm", kind: "mood" },
  { id: "dreamy", name: "Dreamy", kind: "mood" },
  { id: "strong", name: "Strong", kind: "mood" },
  { id: "sad", name: "Sad", kind: "mood" },
  { id: "dark", name: "Dark", kind: "mood" },
  { id: "tense", name: "Tense", kind: "mood" },
  { id: "strange", name: "Strange", kind: "mood" },
  { id: "town", name: "Towns", kind: "use" },
  { id: "exploring", name: "Exploring", kind: "use" },
  { id: "nature", name: "Nature", kind: "use" },
  { id: "battle", name: "Battle", kind: "use" },
  { id: "night", name: "Night", kind: "use" },
  { id: "mystery", name: "Mystery", kind: "use" },
  { id: "horror", name: "Horror", kind: "use" },
  { id: "magic", name: "Magic", kind: "use" },
  { id: "folk", name: "Folk", kind: "use" },
  { id: "rock", name: "Rock", kind: "use" },
  { id: "jazz", name: "Jazz", kind: "use" },
  { id: "leading", name: "Leads on", kind: "use" },
] as const;

/** The id of a tag. */
export type HarmonyTag = (typeof HARMONY_TAGS)[number]["id"];

/** The advice for one scale or chord. */
export interface Guide {
  /** A few words, without a full stop. */
  readonly mood: string;
  /** When to use it: one or two sentences. */
  readonly use: string;
  /** To find it by mood or purpose. */
  readonly tags: readonly HarmonyTag[];
}

/** The advice for each scale. */
export const SCALE_GUIDES: Readonly<Record<string, Guide>> = {
  major: {
    mood: "Happy, bright, safe",
    use: "Towns, menus, victory. The first choice for anything cheerful.",
    tags: ["bright", "town", "folk"],
  },
  minor: {
    mood: "Sad, serious, brave",
    use: "Adventure, battle, night. The first choice for anything with weight.",
    tags: ["sad", "strong", "exploring", "battle", "night"],
  },
  "harmonic-minor": {
    mood: "Dramatic, old, tense",
    use: "Castles, villains, boss fights. Minor with one raised note that pulls hard towards home.",
    tags: ["dark", "tense", "battle"],
  },
  "melodic-minor": {
    mood: "Smooth but uneasy",
    use: "Mystery and jazz. Interesting, but not a scale to start with.",
    tags: ["tense", "strange", "mystery", "jazz"],
  },
  blues: {
    mood: "Rough, relaxed, cool",
    use: "Bars, back streets, riffs. Try 7 chords below it: they clash a little, on purpose.",
    tags: ["strong", "town", "rock", "jazz"],
  },
  "major-pentatonic": {
    mood: "Open, simple, friendly",
    use: "Fields, folk tunes, first melodies. It's very hard to hit a bad note.",
    tags: ["bright", "calm", "nature", "folk"],
  },
  "minor-pentatonic": {
    mood: "Strong, simple",
    use: "Rock riffs and action. Another scale with almost no bad notes.",
    tags: ["strong", "battle", "rock"],
  },
  egyptian: {
    mood: "Open, neither happy nor sad",
    use: "Deserts and wide, empty places.",
    tags: ["calm", "strange", "nature", "exploring"],
  },
  "man-gong": {
    mood: "Soft, thoughtful",
    use: "Calm places and old stories.",
    tags: ["calm", "folk"],
  },
  ritusen: {
    mood: "Light, floating",
    use: "Gardens and gentle travel.",
    tags: ["bright", "calm", "dreamy", "nature", "exploring"],
  },
  hirajoshi: {
    mood: "Sad, delicate",
    use: "Snow, temples, quiet drama. Lovely on plucked instruments.",
    tags: ["sad", "calm", "nature"],
  },
  in: {
    mood: "Dark, still",
    use: "Night scenes and ghosts. Leave a lot of space.",
    tags: ["dark", "calm", "night", "horror"],
  },
  insen: {
    mood: "Tense, empty",
    use: "Suspense and meditation.",
    tags: ["tense", "mystery"],
  },
  iwato: {
    mood: "Unstable, strange",
    use: "Horror, in short doses. Hold a single low note below it instead of chords.",
    tags: ["strange", "tense", "horror"],
  },
  dorian: {
    mood: "Minor, but with hope",
    use: "Folk, exploration, funk. Good when plain minor is too gloomy.",
    tags: ["sad", "strong", "exploring", "folk"],
  },
  phrygian: {
    mood: "Dark, threatening",
    use: "Lava, enemies, heavy riffs. The note just above home does the work.",
    tags: ["dark", "tense", "battle", "rock"],
  },
  lydian: {
    mood: "Dreamy, full of wonder",
    use: "Flight, space, magic. Major with one raised note that seems to float.",
    tags: ["bright", "dreamy", "exploring", "magic"],
  },
  mixolydian: {
    mood: "Happy, but rough",
    use: "Taverns, rock, folk dances. Major with the polish taken off.",
    tags: ["bright", "strong", "town", "folk", "rock"],
  },
  locrian: {
    mood: "Never at rest",
    use: "Horror and short effects. Even its home chord is unstable.",
    tags: ["dark", "tense", "strange", "horror"],
  },
};

/** The advice for each chord. */
export const CHORD_GUIDES: Readonly<Record<string, Guide>> = {
  major: {
    mood: "Bright, stable",
    use: "Everywhere. The usual home in a major scale.",
    tags: ["bright", "town", "folk"],
  },
  minor: {
    mood: "Sad, serious",
    use: "Everywhere. The usual home in a minor scale.",
    tags: ["sad", "exploring", "night"],
  },
  diminished: {
    mood: "Tense, frightened",
    use: "For a moment, just before a stable chord.",
    tags: ["dark", "tense", "horror", "leading"],
  },
  augmented: {
    mood: "Strange, dreamlike",
    use: "For a moment, as a surprise.",
    tags: ["strange", "dreamy", "magic"],
  },
  sus2: {
    mood: "Open, calm",
    use: "In place of major or minor when you don't want to give the mood away.",
    tags: ["calm", "exploring", "nature"],
  },
  sus4: {
    mood: "Waiting",
    use: "Just before the major chord on the same root, which releases it.",
    tags: ["tense", "leading"],
  },
  "dominant-7": {
    mood: "Wants to move on",
    use: "Just before the home chord, built 7 semitones above it. Also everywhere in blues.",
    tags: ["tense", "strong", "jazz", "leading"],
  },
  "major-7": {
    mood: "Warm, dreamy",
    use: "Calm menus, love songs, jazz.",
    tags: ["dreamy", "calm", "town", "jazz"],
  },
  "minor-7": {
    mood: "Soft, relaxed",
    use: "In place of minor, for a gentler sound.",
    tags: ["sad", "calm", "night", "jazz"],
  },
  "half-diminished-7": {
    mood: "Uneasy, sad",
    use: "In minor, before the 7 chord that leads home.",
    tags: ["sad", "tense", "mystery", "jazz", "leading"],
  },
  "diminished-7": {
    mood: "High drama",
    use: "Danger, in the style of a silent film. Follow it with something stable.",
    tags: ["dark", "tense", "horror", "leading"],
  },
  "major-6": {
    mood: "Sweet, old-fashioned",
    use: "Cheerful endings and swing.",
    tags: ["bright", "town", "jazz"],
  },
  "minor-6": {
    mood: "Mysterious",
    use: "Detectives and spies.",
    tags: ["strange", "mystery", "jazz"],
  },
  "add-9": {
    mood: "Wide, shining",
    use: "In place of major, for a more modern sound.",
    tags: ["bright", "dreamy", "magic", "exploring"],
  },
  power: {
    mood: "Strong, neutral",
    use: "Rock and action, and low notes, where fuller chords turn to mud.",
    tags: ["strong", "battle", "rock"],
  },
  octave: {
    mood: "The same note, but bigger",
    use: "To make a bass line or a melody stronger.",
    tags: ["strong", "rock"],
  },
};
