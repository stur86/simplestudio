// The tables of the reference pages. Each entry has a button to hear it.

import { useState } from "react";
import type { JSX, ReactNode } from "react";
import { CHORD_GROUPS } from "../music/chords.ts";
import { NOTE_NAMES } from "../music/notes.ts";
import { SCALE_GROUPS } from "../music/scales.ts";
import type { Song, TrackScale } from "../song/model.ts";
import { BASS_IDEAS, CHORD_PATTERNS, writeIdea } from "./accompaniment.ts";
import { AppletFrame } from "./AppletFrame.tsx";
import type { Demo } from "./book.ts";
import { noteNames } from "./ChordExplorer.tsx";
import { createExample } from "./createExample.ts";
import { DRUM_IDEAS, hitsOf } from "./drumPatterns.ts";
import type { DrumIdea } from "./drumPatterns.ts";
import { CHORD_GUIDES, SCALE_GUIDES } from "../music/guides.ts";
import { chordName, chordsOfScale, homeChord } from "./harmony.ts";
import { createChordSong, createScaleSong, useOneShot } from "./oneShot.ts";
import type { OneShot } from "./oneShot.ts";
import { chordsOfIdea, PROGRESSIONS } from "./progressions.ts";
import type { ProgressionIdea } from "./progressions.ts";
import { RootChoice } from "./ScaleApplets.tsx";

/** The button that plays one entry. */
function HearButton(props: { id: string; name: string; oneShot: OneShot; song: () => Song }): JSX.Element {
  const { id, name, oneShot, song } = props;
  const isPlaying = oneShot.playingId === id;
  return (
    <button
      type="button"
      className={isPlaying ? "ss-button ss-book-hear is-playing" : "ss-button ss-book-hear"}
      aria-label={isPlaying ? `Stop ${name}` : `Play ${name}`}
      onClick={() => oneShot.toggle(id, song())}
    >
      {isPlaying ? "■" : "▶"}
    </button>
  );
}

/** A table that becomes wider than a narrow page scrolls in its own box. */
function Table(props: { heads: readonly string[]; children: ReactNode }): JSX.Element {
  return (
    <div className="ss-book-table">
      <table>
        <thead>
          <tr>
            <th scope="col">Play</th>
            {props.heads.map((head) => (
              <th key={head} scope="col">
                {head}
              </th>
            ))}
          </tr>
        </thead>
        {props.children}
      </table>
    </div>
  );
}

/** The row with the name of a group. */
function GroupRow({ name, columns }: { name: string; columns: number }): JSX.Element {
  return (
    <tr>
      <th scope="colgroup" colSpan={columns} className="ss-book-group">
        {name}
      </th>
    </tr>
  );
}

/** Show all scales. */
export function ScaleTable({ demo }: { demo: Demo }): JSX.Element {
  const [root, setRoot] = useState(9);
  const oneShot = useOneShot(demo);
  return (
    <AppletFrame title="All scales">
      <div className="ss-book-tools">
        <RootChoice root={root} onChange={setRoot} />
      </div>
      <Table heads={["Scale", "Mood and use", "Home chord"]}>
        {SCALE_GROUPS.map(({ name, scales }) => (
          <tbody key={name}>
            <GroupRow name={name} columns={4} />
            {scales.map((type) => {
              const guide = SCALE_GUIDES[type.id]!;
              const home = homeChord(type);
              return (
                <tr key={type.id}>
                  <td>
                    <HearButton
                      id={type.id}
                      name={type.name}
                      oneShot={oneShot}
                      song={() => createScaleSong(root, type.steps)}
                    />
                  </td>
                  <th scope="row">
                    {type.name}
                    <span className="ss-book-notes">{noteNames(root, type.steps)}</span>
                  </th>
                  <td>
                    <em>{guide.mood}.</em> {guide.use}
                  </td>
                  <td>{home ? chordName({ root, chord: home }) : "None"}</td>
                </tr>
              );
            })}
          </tbody>
        ))}
      </Table>
    </AppletFrame>
  );
}

/** Show all kinds of chords. */
export function ChordTable({ demo }: { demo: Demo }): JSX.Element {
  const [root, setRoot] = useState(0);
  const oneShot = useOneShot(demo);
  return (
    <AppletFrame title="All chords">
      <div className="ss-book-tools">
        <RootChoice root={root} label="Root" onChange={setRoot} />
      </div>
      <Table heads={["Chord", "Mood", "When to use it"]}>
        {CHORD_GROUPS.map(({ name, chords }) => (
          <tbody key={name}>
            <GroupRow name={name} columns={4} />
            {chords.map((chord) => (
              <tr key={chord.id}>
                <td>
                  <HearButton
                    id={chord.id}
                    name={chord.name}
                    oneShot={oneShot}
                    song={() => createChordSong(root, chord.steps)}
                  />
                </td>
                <th scope="row">
                  {chord.name}
                  <span className="ss-book-notes">{noteNames(root, chord.steps)}</span>
                </th>
                <td>{CHORD_GUIDES[chord.id]!.mood}</td>
                <td>{CHORD_GUIDES[chord.id]!.use}</td>
              </tr>
            ))}
          </tbody>
        ))}
      </Table>
    </AppletFrame>
  );
}

/** Make a song that plays a progression one time, with a bass, and ends at home. */
function progressionSong(idea: ProgressionIdea, scale: TrackScale): Song {
  const chords = [...chordsOfIdea(idea, scale), chordsOfScale(scale)[0]!];
  const [held] = CHORD_PATTERNS;
  const [longBass] = BASS_IDEAS;
  return createExample({
    bars: chords.length,
    tempo: 120,
    chords: writeIdea(held!, chords, 4, scale),
    bass: writeIdea(longBass!, chords, 4, scale),
  });
}

/** Show the progressions, each in a scale that suits it. */
export function ProgressionTable({ demo }: { demo: Demo }): JSX.Element {
  const [root, setRoot] = useState(9);
  const oneShot = useOneShot(demo);
  return (
    <AppletFrame title="Progressions for common moods">
      <div className="ss-book-tools">
        <RootChoice root={root} onChange={setRoot} />
      </div>
      <Table heads={["Progression", "Chords", "Good for"]}>
        <tbody>
          {PROGRESSIONS.map((idea) => {
            const scale = { root, type: idea.example };
            return (
              <tr key={idea.id}>
                <td>
                  <HearButton
                    id={idea.id}
                    name={idea.name}
                    oneShot={oneShot}
                    song={() => progressionSong(idea, scale)}
                  />
                </td>
                <th scope="row">
                  {idea.name}
                  <span className="ss-book-notes">
                    {NOTE_NAMES[root]} {idea.example}
                  </span>
                </th>
                <td className="ss-book-chords">{chordsOfIdea(idea, scale).map(chordName).join(" – ")}</td>
                <td>{idea.use}</td>
              </tr>
            );
          })}
        </tbody>
      </Table>
    </AppletFrame>
  );
}

/** The names of the drums in a pattern. */
const DRUM_NAMES = { kick: "Kick", snare: "Snare", closedHat: "Closed hat", openHat: "Open hat" };

/** Make a song that plays a drum pattern for four bars. */
function drumSong({ pattern, beatsPerBar, tempo }: DrumIdea): Song {
  return createExample({ bars: 4, beatsPerBar, tempo, drums: hitsOf(pattern, beatsPerBar, 4) });
}

/** Show one bar of a pattern: a row for each drum, a cell for each half beat. */
function PatternPicture({ pattern }: Pick<DrumIdea, "pattern">): JSX.Element {
  const rows = (["openHat", "closedHat", "snare", "kick"] as const).filter((drum) => pattern[drum]);
  return (
    <div className="ss-book-pattern">
      {rows.map((drum) => (
        <div key={drum} className="ss-book-pattern-row">
          <span className="ss-book-pattern-name">{DRUM_NAMES[drum]}</span>
          {[...pattern[drum]!].map((step, index) => (
            <span
              key={index}
              aria-hidden
              className={["ss-book-step", index % 2 === 0 && "is-beat", step === "x" && "is-hit"]
                .filter(Boolean)
                .join(" ")}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

/** Show the drum patterns. */
export function DrumTable({ demo }: { demo: Demo }): JSX.Element {
  const oneShot = useOneShot(demo);
  return (
    <AppletFrame title="Drum patterns to start from">
      <Table heads={["Pattern", "One bar", "Tempo"]}>
        {[4, 3, 2].map((beats) => (
          <tbody key={beats}>
            <GroupRow name={`${beats} beats per bar`} columns={4} />
            {DRUM_IDEAS.filter(({ beatsPerBar }) => beatsPerBar === beats).map((idea) => (
              <tr key={idea.id}>
                <td>
                  <HearButton id={idea.id} name={idea.name} oneShot={oneShot} song={() => drumSong(idea)} />
                </td>
                <th scope="row">{idea.name}</th>
                <td>
                  <PatternPicture pattern={idea.pattern} />
                </td>
                <td>{idea.tempo}</td>
              </tr>
            ))}
          </tbody>
        ))}
      </Table>
    </AppletFrame>
  );
}
