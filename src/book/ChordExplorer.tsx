// The applets that explain chords: one to hear each kind, and one with the chords of a scale.

import { useState } from "react";
import type { JSX } from "react";
import { CHORD_GROUPS, getChord } from "../music/chords.ts";
import { NOTE_NAMES } from "../music/notes.ts";
import { AppletFrame, PlayButton } from "./AppletFrame.tsx";
import type { Demo } from "./book.ts";
import { CHORD_GUIDES } from "../music/guides.ts";
import { chordName, chordsOfScale, chordSteps, FIRST_SCALE } from "./harmony.ts";
import { createChordSong, createVoicedChordSong, useOneShot } from "./oneShot.ts";
import { MarkedKeys, RootChoice } from "./ScaleApplets.tsx";

/** Name the notes of a chord, from the root up. */
export function noteNames(root: number, steps: readonly number[]): string {
  return steps.map((step) => NOTE_NAMES[(root + step) % 12]).join(" ");
}

/** Let the reader hear each kind of chord on each root. */
export function ChordExplorer({ demo }: { demo: Demo }): JSX.Element {
  const [root, setRoot] = useState(9);
  const [chordId, setChordId] = useState("minor");
  const { playingId, play, toggle } = useOneShot(demo);
  const chord = getChord(chordId);
  const guide = CHORD_GUIDES[chordId]!;

  /** Show another chord, and play it at once: to hear it is the purpose. */
  function choose(nextRoot: number, nextId: string): void {
    setRoot(nextRoot);
    setChordId(nextId);
    play("chord", createChordSong(nextRoot, getChord(nextId).steps));
  }

  return (
    <AppletFrame title="Listen to a chord">
      <div className="ss-book-tools">
        <PlayButton
          isPlaying={playingId !== null}
          onToggle={() => toggle("chord", createChordSong(root, chord.steps))}
        />
        <RootChoice root={root} label="Root" onChange={(next) => choose(next, chordId)} />
        <label className="ss-select">
          <span className="ss-select-label">Chord</span>
          <select
            className="ss-select-input"
            value={chordId}
            onChange={(event) => choose(root, event.currentTarget.value)}
          >
            {CHORD_GROUPS.map(({ name, chords }) => (
              <optgroup key={name} label={name}>
                {chords.map(({ id, name: kind }) => (
                  <option key={id} value={id}>
                    {kind}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
      </div>
      <MarkedKeys marked={new Set(chordSteps({ root, chord }))} root={root} />
      <p aria-live="polite">
        <strong>
          {NOTE_NAMES[root]} {chord.name.toLowerCase()}
        </strong>
        : {noteNames(root, chord.steps)}. {guide.mood}. {guide.use}
      </p>
    </AppletFrame>
  );
}

/** Show how the chords of A minor come from its notes. */
export function ScaleChords({ demo }: { demo: Demo }): JSX.Element {
  const chords = chordsOfScale(FIRST_SCALE);
  const [chosen, setChosen] = useState(0);
  const { play } = useOneShot(demo);
  const { root, chord } = chords[chosen]!;
  return (
    <AppletFrame title="The seven chords of A minor">
      <div className="ss-book-bars" role="group" aria-label="Chords of the scale">
        {chords.map((other, index) => (
          <button
            key={chordName(other)}
            type="button"
            className="ss-button ss-book-chord"
            aria-pressed={index === chosen}
            onClick={() => {
              setChosen(index);
              play("chord", createVoicedChordSong(other));
            }}
          >
            {chordName(other)}
          </button>
        ))}
      </div>
      <MarkedKeys marked={new Set(chordSteps({ root, chord }))} root={root} />
      <p aria-live="polite">
        Start on {NOTE_NAMES[root]}, then skip a white key, take one, skip one, take one:{" "}
        {noteNames(root, chord.steps)}. That gives {NOTE_NAMES[root]} {chord.name.toLowerCase()}.
      </p>
    </AppletFrame>
  );
}
