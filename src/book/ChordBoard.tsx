// Chords in slots, one for each bar: as an example, and for the reader's own song.

import { useEffect, useState, useSyncExternalStore } from "react";
import type { JSX } from "react";
import { useEngine } from "../applets/EngineContext.tsx";
import type { BarRange } from "../editor/geometry.ts";
import type { Engine } from "../engine/engine.ts";
import type { Player } from "../player/player.ts";
import { playPreview } from "../session/notePreview.ts";
import { useSession } from "../session/useSession.ts";
import { applyCommand } from "../song/commands.ts";
import type { SongCommand } from "../song/commands.ts";
import type { Song, TrackScale } from "../song/model.ts";
import { barTicks } from "../song/query.ts";
import { randomId } from "../editor/randomId.ts";
import { CHORD_PATTERNS, patternOf, writeChords } from "./accompaniment.ts";
import { AppletFrame, PlayButton, useIsPlaying } from "./AppletFrame.tsx";
import type { Book, Demo } from "./book.ts";
import type { ChordRollProps } from "./ChordRoll.tsx";
import { ChordRoll } from "./ChordRoll.tsx";
import { Choice, ErrorMessage, HistoryButtons, IdeaPicker, playBars, SectionButtons } from "./EditTools.tsx";
import { chordName, chordsOfScale, FIRST_SCALE, readChords, readerScale, setReaderScale, voicing } from "./harmony.ts";
import type { BarChord, KeyChord } from "./harmony.ts";
import { findPart } from "./parts.ts";
import { chordsOfIdea, isTense, progressionsFor } from "./progressions.ts";
import type { ProgressionIdea } from "./progressions.ts";
import { useQuestion } from "./Question.tsx";
import { ScaleLine } from "./ScaleApplets.tsx";
import { regionAt } from "./writing.ts";

/** Give the bar that is heard now, and render again when it changes; null while nothing plays. */
export function usePlayingBar(player: Player, song: Song): number | null {
  const isPlaying = useIsPlaying(player);
  const [bar, setBar] = useState<number | null>(null);
  const ticks = barTicks(song);
  useEffect(() => {
    if (!isPlaying) return;
    let frame = requestAnimationFrame(function look() {
      const tick = player.position();
      setBar(tick === null ? null : Math.floor(tick / ticks));
      frame = requestAnimationFrame(look);
    });
    return () => cancelAnimationFrame(frame);
  }, [player, isPlaying, ticks]);
  return isPlaying ? bar : null;
}

/** Play a chord for a short time, unless the song plays: one more chord would confuse. */
function hearChord(engine: Engine, player: Player, song: Song, chord: KeyChord): void {
  const track = findPart(song, "chords");
  if (!track || player.isPlaying()) return;
  for (const pitch of voicing(chord)) playPreview(engine, song, track, pitch);
}

/** Properties of `ChordSlots`. */
interface ChordSlotsProps {
  chords: readonly (BarChord | null)[];
  /** The bars that have a slot. */
  bars: BarRange;
  scale: TrackScale;
  playingBar: number | null;
  onChange: (bar: number, chord: KeyChord | null) => void;
}

/** Show a slot for each bar, and the chords of the scale for the chosen slot. */
function ChordSlots(props: ChordSlotsProps): JSX.Element {
  const { chords, bars, scale, playingBar, onChange } = props;
  const [wantedBar, setWantedBar] = useState(bars.from);
  // Another section or a shorter song can come while a slot is chosen.
  const bar = wantedBar >= bars.from && wantedBar < bars.to ? wantedBar : bars.from;
  const present = chords[bar]?.chord;
  const slots = Array.from({ length: bars.to - bars.from }, (_, index) => bars.from + index);
  return (
    <>
      <div className="ss-book-slots" role="group" aria-label="Bars">
        {slots.map((slot) => {
          const chord = chords[slot];
          const name = !chord ? "–" : chord.chord ? chordName(chord.chord) : "Other";
          return (
            <button
              key={slot}
              type="button"
              className={slot === playingBar ? "ss-book-slot is-playing" : "ss-book-slot"}
              aria-pressed={slot === bar}
              aria-label={`Bar ${slot + 1}: ${chord ? name : "no chord"}`}
              onClick={() => setWantedBar(slot)}
            >
              <span className="ss-book-slot-bar">Bar {slot + 1}</span>
              {name}
            </button>
          );
        })}
      </div>
      <div className="ss-book-bars" role="group" aria-label={`Chord for bar ${bar + 1}`}>
        <span className="ss-select-label">Bar {bar + 1}</span>
        {chordsOfScale(scale).map((chord, degree) => (
          <button
            key={degree}
            type="button"
            className="ss-button ss-book-chord"
            aria-pressed={present?.root === chord.root && present.chord.id === chord.chord.id}
            onClick={() => onChange(bar, chord)}
          >
            {chordName(chord)}
            {degree === 0 && <small> home</small>}
            {isTense(chord) && <small> tense</small>}
          </button>
        ))}
        <button type="button" className="ss-button" disabled={!chords[bar]} onClick={() => onChange(bar, null)}>
          No chord
        </button>
      </div>
    </>
  );
}

/** What the reader can see on the roll below the slots. */
const SHARED_NOTES = "When a band runs on into the next bar, both chords have that note.";

/** Show where the notes of the chords are on the piano. */
function ProgressionRoll(props: ChordRollProps): JSX.Element {
  return (
    <div className="ss-book-roll is-chords">
      <ChordRoll {...props} />
    </div>
  );
}

/** Make the commands that change the chord of one bar, and keep the way in which it is played. */
function chordCommands(
  song: Song,
  region: BarRange,
  bar: number,
  chord: KeyChord | null,
  newId: () => string,
): SongCommand[] {
  return writeChords(song, { from: bar, to: bar + 1 }, [chord], patternOf(song, region), newId);
}

/** Give the chords of a progression for each bar, repeated to the end. */
function repeated(idea: ProgressionIdea, scale: TrackScale, { from, to }: BarRange): KeyChord[] {
  const chords = chordsOfIdea(idea, scale);
  return Array.from({ length: to - from }, (_, index) => chords[index % chords.length]!);
}

/** Four chords of A minor in a loop, which the reader can change without an effect on the song. */
export function ProgressionDemo({ demo }: { demo: Demo }): JSX.Element {
  const engine = useEngine();
  const { store, player } = demo;
  const song = useSyncExternalStore(store.subscribe, store.getSong);
  const isPlaying = useIsPlaying(player);
  const playingBar = usePlayingBar(player, song);
  const ideas = progressionsFor(FIRST_SCALE);
  const bars = { from: 0, to: song.bars };

  /** Name the progression in the slots. */
  const names = readChords(song).map((bar) => (bar?.chord ? chordName(bar.chord) : ""));
  const present = ideas.find((idea) =>
    repeated(idea, FIRST_SCALE, bars).every((chord, index) => chordName(chord) === names[index]),
  );

  function write(id: string): void {
    const idea = ideas.find((other) => other.id === id);
    if (idea) store.dispatch(writeChords(song, bars, repeated(idea, FIRST_SCALE, bars), CHORD_PATTERNS[1]!, randomId));
  }

  return (
    <AppletFrame title="Four chords in a circle">
      <div className="ss-book-tools">
        <PlayButton
          isPlaying={isPlaying}
          onToggle={() => (isPlaying ? player.stop() : player.play())}
        />
        <Choice
          label="Progression"
          value={present?.id ?? "own"}
          options={[
            ...ideas.map(({ id, name }) => [id, name] as const),
            ...(present ? [] : [["own", "Your own"] as const]),
          ]}
          onChange={write}
        />
      </div>
      <ChordSlots
        chords={readChords(song)}
        bars={bars}
        scale={FIRST_SCALE}
        playingBar={playingBar}
        onChange={(bar, chord) => {
          store.dispatch(chordCommands(song, bars, bar, chord, randomId));
          if (chord) hearChord(engine, player, store.getSong(), chord);
        }}
      />
      <ProgressionRoll song={song} player={player} range={bars} />
      <p className="ss-book-small">Choose a bar, then choose the chord for it. {SHARED_NOTES}</p>
    </AppletFrame>
  );
}

/** Properties of `YourChords`. */
export interface YourChordsProps {
  book: Book;
  title: string;
  /** Show only the first bar, for the first chord of the song. */
  onlyHome?: boolean;
}

/** Let the reader write the chords of the song, one for each bar. */
export function YourChords({ book, title, onlyHome = false }: YourChordsProps): JSX.Element {
  const engine = useEngine();
  const { session, player } = book;
  const { song, state } = useSession(session);
  const playingBar = usePlayingBar(player, song);
  const [ask, question] = useQuestion();
  const chosenScale = readerScale(song);
  const scale = chosenScale ?? FIRST_SCALE;
  const region = regionAt(song, state.range.from);
  const bars = onlyHome ? { from: region.from, to: region.from + 1 } : region;
  const chords = readChords(song);

  /** Send commands for a song that has a chord part, which starts now if it is missing. */
  function send(commandsFor: (song: Song) => SongCommand[]): void {
    const present = session.getSong();
    const start = findPart(present, "chords") ? [] : setReaderScale(present, scale, session.newId);
    session.send([...start, ...commandsFor(start.reduce(applyCommand, present))]);
  }

  function choose(bar: number, chord: KeyChord | null): void {
    send((ready) => chordCommands(ready, region, bar, chord, session.newId));
    if (chord) hearChord(engine, player, session.getSong(), chord);
  }

  /** Write a progression. Chords that the reader chose do not go without a question. */
  function write(idea: ProgressionIdea): void {
    const run = () =>
      send((ready) =>
        writeChords(ready, region, repeated(idea, scale, region), patternOf(ready, region), session.newId),
      );
    if (hasOwnChords()) ask("This will replace the chords you chose. Continue?", run);
    else run();
  }

  /** Tell if there are two chords or more that are no idea. One can be from the chapter before. */
  function hasOwnChords(): boolean {
    const names = chords
      .slice(region.from, region.to)
      .map((bar) => (bar ? (bar.chord ? chordName(bar.chord) : "?") : ""));
    if (names.filter((name) => name !== "").length < 2) return false;
    return !progressionsFor(scale).some((idea) =>
      repeated(idea, scale, region).every((chord, index) => chordName(chord) === names[index]),
    );
  }

  /** Copy the first four bars over the others. */
  function repeatFour(): void {
    const first = chords.slice(region.from, region.from + 4).map((bar) => bar?.chord ?? null);
    const all = Array.from({ length: region.to - region.from }, (_, index) => first[index % 4] ?? null);
    send((ready) => writeChords(ready, region, all, patternOf(ready, region), session.newId));
  }

  function togglePlay(): void {
    if (!state.isPlaying) playBars(session, bars);
    session.togglePlay();
  }

  return (
    <AppletFrame title={title} isOwnSong>
      <div className="ss-book-tools">
        <PlayButton isPlaying={state.isPlaying} onToggle={togglePlay} />
        <HistoryButtons session={session} />
      </div>
      {!onlyHome && <SectionButtons song={song} range={state.range} onShow={session.setRange} />}
      <ChordSlots chords={chords} bars={bars} scale={scale} playingBar={playingBar} onChange={choose} />
      {!onlyHome && (
        <>
          <ProgressionRoll song={song} player={player} range={bars} />
          <p className="ss-book-small">{SHARED_NOTES}</p>
          <div className="ss-book-tools">
            <IdeaPicker ideas={progressionsFor(scale)} onUse={write} />
            {region.to - region.from > 4 && (
              <button type="button" className="ss-button" onClick={repeatFour}>
                Repeat the first four bars
              </button>
            )}
          </div>
          {question}
        </>
      )}
      <ScaleLine scale={chosenScale} />
      <ErrorMessage session={session} />
    </AppletFrame>
  );
}
