// The open chord track: one cell for the chord of each bar, the notes that they make, and the
// rhythm of each bar.

import { useRef, useState } from "react";
import type { JSX, KeyboardEvent as ReactKeyboardEvent, ReactNode } from "react";
import { CHORD_GROUPS, getChord } from "../music/chords.ts";
import { NOTE_NAMES } from "../music/notes.ts";
import type { Session, SessionState } from "../session/session.ts";
import type { BarChord, ChordTrack, Song } from "../song/model.ts";
import { chordsOfTrack } from "../song/query.ts";
import { BeatLine } from "./BeatLine.tsx";
import { rhythmForBar } from "./chordDrop.ts";
import { ChordKeys } from "./ChordKeys.tsx";
import { nameOfChord } from "./ChordMarks.tsx";
import { SectionFrames } from "./SectionFrames.tsx";
import { TrackStrip } from "./TrackStrip.tsx";
import { cssVariables, examplePitch } from "./trackView.ts";

/** The octaves to choose from. The highest chord on the last one is still a MIDI note. */
const OCTAVES = [1, 2, 3, 4, 5, 6, 7];

/** A chord without its bar and its rhythm. */
type ChordValue = Omit<BarChord, "bar" | "rhythm">;

/** Properties of `ChordEditor`. */
export interface ChordEditorProps {
  session: Session;
  song: Song;
  track: ChordTrack;
  state: SessionState;
  /** The bars with a chord that an open operation would replace. */
  markedBars: readonly number[];
  playhead: ReactNode;
}

/** Let the user write the chords and the rhythm of a track. */
export function ChordEditor(props: ChordEditorProps): JSX.Element {
  const { session, song, track, state, markedBars, playhead } = props;
  const { range } = state;
  const { id: trackId } = track;
  const lane = useRef<HTMLDivElement>(null);
  const [chosenBar, setChosenBar] = useState<number | null>(null);
  const [lastChord, setLastChord] = useState<ChordValue | null>(null);

  const chords = new Map(chordsOfTrack(song, trackId).map((chord) => [chord.bar, chord]));
  // The song can become shorter.
  const bar = chosenBar !== null && chosenBar < song.bars ? chosenBar : null;
  const bars = Array.from({ length: range.to - range.from }, (_, index) => range.from + index);

  /** Let the user hear a chord. */
  function hear({ pitch, type }: ChordValue): void {
    for (const step of getChord(type).steps) session.previewNote(pitch + step);
  }

  /** Give a bar another chord, or none. */
  function change(at: number, chord: ChordValue | null): void {
    const rhythm = rhythmForBar(song, trackId, at);
    const next = chord && { ...chord, ...(rhythm && { rhythm }) };
    const isDone = session.send({ type: "setChord", trackId, bar: at, chord: next });
    if (!isDone || !chord) return;
    setLastChord(chord);
    hear(chord);
  }

  /** Give the chord for a bar that has none: the last one, or that of the bar before. */
  function newChord(at: number): ChordValue {
    const before = [...chords.values()].findLast((chord) => chord.bar < at);
    const { pitch, type } = lastChord ?? before ?? firstChord(song, trackId);
    return { pitch, type };
  }

  /** Select a bar. An empty one gets a chord. */
  function press(at: number): void {
    setChosenBar(at);
    const chord = chords.get(at);
    if (!chord) change(at, newChord(at));
    else hear(chord);
  }

  /** Go to another bar with the arrows, or remove the chord. */
  function handleKey(event: ReactKeyboardEvent, at: number): void {
    const next = event.key === "ArrowRight" ? at + 1 : event.key === "ArrowLeft" ? at - 1 : null;
    if (next !== null) {
      event.preventDefault();
      const cell = lane.current?.querySelector<HTMLElement>(`[data-bar="${next}"]`);
      if (!cell) return;
      cell.focus();
      setChosenBar(next);
    } else if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      if (chords.has(at)) change(at, null);
    }
  }

  return (
    <div className="ss-chord-editor">
      <div
        ref={lane}
        className="ss-chord-lane"
        role="group"
        aria-label="Chords"
        style={cssVariables({ "--ss-bars": bars.length })}
        onContextMenu={(event) => event.preventDefault()}
      >
        <SectionFrames song={song} trackId={trackId} range={range} />
        {bars.map((at) => {
          const chord = chords.get(at);
          const name = chord ? nameOfChord(chord) : null;
          const classes = ["ss-chord-cell"];
          if (!chord) classes.push("is-empty");
          if (markedBars.includes(at)) classes.push("is-marked");
          return (
            <button
              key={at}
              type="button"
              className={classes.join(" ")}
              data-bar={at}
              aria-label={`Bar ${at + 1}: ${name ?? "no chord"}`}
              title={name ?? "Click to add a chord"}
              aria-pressed={at === bar}
              onClick={() => press(at)}
              onContextMenu={() => chord && change(at, null)}
              onKeyDown={(event) => handleKey(event, at)}
            >
              {name ?? "+"}
            </button>
          );
        })}
      </div>
      <ChordChoice
        bar={bar}
        chord={bar === null ? null : (chords.get(bar) ?? null)}
        fallback={bar === null ? null : newChord(bar)}
        onChange={(chord) => bar !== null && change(bar, chord)}
      />
      <div className="ss-chord-editor-notes">
        <ChordKeys song={song} trackId={trackId} range={range} onPress={session.previewNote} />
        <TrackStrip song={song} trackId={trackId} range={range} playhead={playhead} />
      </div>
      <BeatLine
        song={song}
        track={track}
        range={range}
        playhead={playhead}
        grid={state.grid}
        tool={state.tool}
        onEdit={session.send}
        newId={session.newId}
      />
    </div>
  );
}

/** Give a C chord at a pitch that suits the instrument. */
function firstChord(song: Song, trackId: string): ChordValue {
  const pitch = examplePitch(song, trackId);
  return { pitch: pitch - (pitch % 12), type: "major" };
}

/** Properties of `ChordChoice`. */
interface ChordChoiceProps {
  /** The selected bar; null for none. */
  bar: number | null;
  /** The chord of the selected bar. */
  chord: ChordValue | null;
  /** The chord to start from if the bar has none. */
  fallback: ChordValue | null;
  onChange: (chord: ChordValue | null) => void;
}

/** Show the root, the octave and the type of the chord of one bar. */
function ChordChoice({ bar, chord, fallback, onChange }: ChordChoiceProps): JSX.Element {
  const shown = chord ?? fallback;
  if (bar === null || !shown) {
    return <div className="ss-chord-choice">Click a bar to add or change its chord.</div>;
  }
  const { pitch, type } = shown;
  const root = pitch % 12;
  const octave = Math.floor(pitch / 12) - 1;
  const octaves = OCTAVES.includes(octave) ? OCTAVES : [octave, ...OCTAVES];
  return (
    <div className="ss-chord-choice" role="group" aria-label={`Chord of bar ${bar + 1}`}>
      <span className="ss-chord-choice-bar">Bar {bar + 1}</span>
      <select
        aria-label="Root of the chord"
        className="ss-select-input"
        value={root}
        onChange={(event) =>
          onChange({ type, pitch: pitch - root + Number(event.currentTarget.value) })
        }
      >
        {NOTE_NAMES.map((name, step) => (
          <option key={step} value={step}>
            {name}
          </option>
        ))}
      </select>
      <select
        aria-label="Octave of the chord"
        className="ss-select-input"
        value={octave}
        onChange={(event) =>
          onChange({ type, pitch: root + 12 * (Number(event.currentTarget.value) + 1) })
        }
      >
        {octaves.map((number) => (
          <option key={number} value={number}>
            {number}
          </option>
        ))}
      </select>
      <select
        aria-label="Type of the chord"
        className="ss-select-input"
        value={chord ? type : ""}
        onChange={(event) => {
          const next = event.currentTarget.value;
          onChange(next === "" ? null : { pitch, type: next });
        }}
      >
        <option value="">No chord</option>
        {CHORD_GROUPS.map(({ name, chords }) => (
          <optgroup key={name} label={name}>
            {chords.map(({ id, name: chordName }) => (
              <option key={id} value={id}>
                {chordName}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </div>
  );
}
