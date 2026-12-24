# Plan for the tutorial book

Status: all ten chapters and the reference pages are built. Two checks remain, and only people can
do them: a reader who knows no music (step 5), and a musician who listens to the examples and
reads the mood tables.

## Goal

A reader who knows no music theory composes their own short piece, for example a loop for a game,
and knows why it works. The composition is an open exercise: the book gives hints and
recommendations, and the reader makes all the choices.

The book is part of the website. It is not in the standalone program.

## Rules for the text

- One idea for each page. Hear it first, then read the name for it, then try it.
- Write in natural, plain English for an intelligent adult who has not studied music. Vary the
  sentences, use contractions, and give the reason for a piece of advice. Do not write as for a
  child, and do not use ASD-STE100 here: it is for the rest of the project.
- No staff notation and no Roman numerals. Give a term only if the studio shows it
  or if the reader needs it to search for more.
- Theory is a set of defaults that work, not laws. Say "this usually sounds good", and tell how
  to break the rule.
- Each chapter has the same parts: a sound to play, a short text with one or two applets, a step
  for the reader's song, and a summary of three lines.
- A step for the song is a task with a free result: "write a drum line", not "put a kick here".
  Give one recommendation for readers who do not know what to choose, and say that it is only that.
- Never call the reader's music wrong. There is no score and no correct answer.
- A chapter takes about 5 to 10 minutes. The reader can skip chapters.

## Chapters

The book has two songs:

- **The example song** is fixed. It shows each idea, and the reader can listen to it and change it
  in the applets. It uses A minor (only white keys) and the chords Am, F, C, G, a common sound in
  games.
- **The reader's song** is free: any tempo, scale, chords, instruments and length. The book
  recommends 8 bars with four parts, because that is small enough to finish.

| # | Chapter | Main ideas | Applet | Task for the reader's song |
|---|---|---|---|---|
| 1 | What is in a song | Drums, bass, chords and melody each have a job | The finished song, with a switch for each part | Choose a mood or a place, for example "a forest at night" |
| 2 | Beat, bar and tempo | Count to 4; the first beat is the strong one; slow and fast | Drum loop with a tempo slider, and 2, 3 or 4 beats | Choose a tempo and beats that agree with the mood |
| 3 | A drum line | Kick on 1 and 3, snare on 2 and 4, hats between; a small change in the last bar | Drum grid | Write a drum line, or decide to have none |
| 4 | Notes and scales | High and low, octaves, the home note; a scale is a set of notes that fit | Keyboard that marks a scale; the same tune in major and minor | Choose a scale. Recommended: A minor, or C major for a happy song |
| 5 | Chords | Three notes together; major and minor; take every other note of the scale | Chord player | Find a home chord |
| 6 | Chord progressions | Leave home, make tension, come back; one chord for each bar | Four slots that play in a loop, with only the chords of the scale | Write a progression. Recommended: four chords, the first one is home |
| 7 | A melody | Start from the notes of the chord; small steps and few jumps; repeat, then change; leave gaps | Roll above the chords, which shows the chord notes | Write a melody. Recommended: start with two bars and repeat them |
| 8 | Accompaniment and bass | Bass plays the root; long, repeated or broken chords; keep away from the melody | The same chords in three patterns | Write a bass, and choose a pattern for the chords |
| 9 | From a loop to a piece | Sections, repeat with a change, A-A-B-A; an end that goes back to the start | Section blocks to put in order | Repeat, change and order the parts |
| 10 | Sounds and the finish | Choose instruments, one sound for each job, volumes; loops for games | Instrument picker and volumes | Choose the sounds, and open the song in the studio |

The order is different from the list in `CLAUDE.md` in two places:

- Drums come early. They need only the beat, so the reader makes something good in chapter 3.
- The melody comes after the chords. With chords below it, it is easy to find notes that fit.

## Hints

Each task has three kinds of help. All are optional.

- **Suggestions:** two or three starting points in the text, by mood. For example: "calm: 70 to 90 beats
  per minute; battle: 140 or more".
- **"Use this idea":** a button that writes a simple start, such as a drum pattern or a
  progression, in the scale of the reader. It is one undo step, and it asks before it replaces
  notes. The reader then changes it. This also helps a reader who skipped a chapter.
- **Things to try:** short questions about the reader's own music. For example: "Does the last
  chord lead back to the first one?" or "Is there a gap where the melody can breathe?"

The applets help without limits: the roll marks the notes of the scale and of the present chord,
but the reader can put a note anywhere.

All 19 scales are permitted, but the advice for chords must work for each of them:

- In scales with seven notes, make the chords from every other note of the scale.
- Smaller scales do not have enough notes for this. Take the chords from a seven-note scale on the
  same root that contains the small one: major, minor, Phrygian or Locrian (`CHORD_SOURCES`). Only
  the extra note of the blues scale is in none of them. Use the small scale for the melody.
- Tell the reader that the more exotic scales are more difficult, and give a link to the
  reference page.

## Reference pages

Each entry has a play button, its notes from a root that the reader selects, its mood, its use, and
what goes with it. The program calculates the notes, and the chords that fit in each scale. Only
the mood and the advice are written by hand.

Moods are habits of our culture, not facts. Tempo and instrument change them. The page must say so.
Above each table, a short guide gives a first choice: major or minor for the scale, and the chords
of that scale.

### Scales (all 19)

"Home chord" is the chord on the root that fits the scale.

| Scale | Mood | Use | Home chord |
|---|---|---|---|
| Major | Happy, bright, safe | Towns, menus, victory | Major |
| Minor | Sad, serious, brave | Adventure, battle, night | Minor |
| Harmonic minor | Dramatic, old, tense | Castles, villains, boss fights | Minor |
| Melodic minor | Smooth but uneasy | Mystery, jazz; not a first choice | Minor |
| Blues | Rough, relaxed, cool | Bars, streets, riffs | 7 (it clashes a little, on purpose) |
| Major pentatonic | Open, simple, friendly | Fields, folk tunes, first melodies | Major |
| Minor pentatonic | Strong, simple | Rock riffs, action; almost no wrong notes | Minor |
| Egyptian (suspended) | Open, neither happy nor sad | Deserts, wide places | Sus 2 or Sus 4 |
| Man Gong (blues minor) | Soft, thoughtful | Calm places, old stories | None is complete: play root and minor third |
| Ritusen (blues major) | Light, floating | Gardens, travel | Sus 2 or Sus 4 |
| Hirajoshi | Sad, delicate | Temples, snow, quiet drama | Minor |
| In (Miyako-bushi) | Dark, still | Night scenes, ghosts | Sus 4 |
| Insen | Tense, empty | Suspense, meditation | Sus 4 |
| Iwato | Unstable, strange | Horror; short pieces | None: hold the root alone |
| Dorian | Minor, but with hope | Folk, exploration, funk | Minor |
| Phrygian | Dark, threatening | Lava, enemies, metal | Minor |
| Lydian | Dreamy, full of wonder | Flight, space, magic | Major |
| Mixolydian | Happy, but rough | Taverns, rock, folk dances | Major or 7 |
| Locrian | Never at rest | Horror, short effects | Diminished |

### Chords (all 16)

| Chord | Mood | When to use it |
|---|---|---|
| Major | Bright, stable | Everywhere; the usual home in a major scale |
| Minor | Sad, serious | Everywhere; the usual home in a minor scale |
| Diminished | Tense, frightened | For a short time, before a stable chord |
| Augmented | Strange, dreamlike | For a short time, as a surprise |
| Sus 2 | Open, calm | In place of major or minor, to hide the mood |
| Sus 4 | Waiting | Just before the major chord on the same root |
| 7 | Wants to move | Before the home chord, from 7 semitones above home; blues |
| Major 7 | Warm, dreamy | Calm menus, love, jazz |
| Minor 7 | Soft, relaxed | In place of minor, for a gentle sound |
| Minor 7♭5 | Uneasy, sad | In minor, before the 7 chord that goes home |
| Diminished 7 | High drama | Danger, silent-film suspense; then resolve it |
| Major 6 | Sweet, old-fashioned | Cheerful endings, swing |
| Minor 6 | Mysterious | Detectives, spies |
| Add 9 | Wide, shining | In place of major, for a modern sound |
| Power (5th) | Strong, neutral | Rock and action; low notes, where full chords are not clear |
| Octave | Same note, larger | Make a bass line or a melody stronger |

### Other pages

- **Progressions:** 14 examples for common moods, each with a play button. This helps
  beginners more than the list of chords.
- **Drum patterns:** 8, for example rock, dance, slow, march and waltz.
- **Words:** one line for each term in the book.

## How to build it

### Pages
- Put one HTML file for each chapter in `book/`, and replace `tutorial.html` with the table of
  contents. The text is in the HTML, so it is easy to edit, and it shows before the script loads.
- An applet is an empty element, for example `<div data-applet="drum-grid"></div>`. One script for
  all pages, `src/app/book.tsx`, fills it.
- The reference tables come from `SCALE_GROUPS` and `CHORD_GROUPS`. The guide texts are in
  `src/book/`, by id. A test checks that each scale and chord has a text, so a new scale cannot
  be forgotten.

### Parts that we can use now
- `Keyboard`, `InstrumentApplet`, `InstrumentPicker`: ready for other pages.
- `PianoRoll`: takes a song and reports commands. It can show a scale, a drum track, other tracks
  behind the notes, or be read only.
- `TrackStrip`: a small picture of a track.
- `createSongStore`, `createPlayer`, `createPagePlayer`: play and undo for each applet.

### New parts, in `src/book`
- A small frame for all applets: Play, Reset, and only one applet that plays at a time.
- The roll applet (for drums, chords and melody), the chord player, the progression slots, the
  part switches and the section blocks.
- The hints: "Use this idea", and the chords that fit the reader's scale. This logic has no
  React, so tests can check it for each scale.

### The reader's song
- Each part is a track with a fixed id: `drums`, `chords`, `bass`, `melody` (`src/book/parts.ts`).
  A chapter that needs an earlier part finds it by this id. If the part is not there, because the
  reader skipped a chapter or wants none, the chapter must still work.
- "Your song so far" is in each chapter. It shows and plays all parts together.
- When another tab, or the Back button, shows an old page of the book, the page takes the newest
  saved song (`src/app/bookSong.ts`).
- Chapter 9 adds sections, all of the same length and with all four parts. The tools (ideas, copy
  bars) then write only in one copy of a section, so that they do not write the same notes into
  linked copies two times.
- It starts empty, and the same song goes through all chapters. Each task shows only the part that
  it needs. The choice of a scale also starts the three parts with pitches, because a track holds it.
- It stays in `localStorage` with its own key, so it never changes the song of the studio.
- "Open in the studio" gives the song to `studio.html`. If the studio has a song, it must ask
  before it replaces it, as "Open..." does now, because this also clears the undo history.

### Changes to the rules
- `book.tsx` needs the real engine, so it can import it, as `startStudio.tsx` does.
- The book has one style sheet, `src/app/book.css`, that imports the applet and editor styles.

## Steps

1. **Test the method (done).** Build chapter 3 (drums) complete, with the frame, the saved song, the
   hints and "Open in the studio". Then decide if the style and the length are correct, before more chapters are written.
2. **Reference pages (done).**
3. **Chapters 1, 2, 4, 5 and 6 (done).**
4. **Chapters 7 to 10 (done).** A reader can make a complete song.
5. **Test with a reader** who knows no music. Correct the places where they stop.

A person who knows music must listen to the examples and check the mood tables. Tests cannot tell
if music sounds good.

## Not in the book

Phones: a later pass. The applets are made for a mouse for now.

Staff notation, key changes, counterpoint, mixing in detail, and swing. Beats per bar
are 2, 3 or 4, because the studio has no others.
