// The applets about scales: a keyboard to explore them, and the scale of the reader's song.

import { useMemo, useState } from "react";
import type { JSX } from "react";
import { useEngine } from "../applets/EngineContext.tsx";
import { startNote } from "../applets/audition.ts";
import { Keyboard } from "../applets/Keyboard.tsx";
import { useHeldNotes } from "../applets/useHeldNotes.ts";
import { createInstrument } from "../instruments/instrument.ts";
import { NOTE_NAMES } from "../music/notes.ts";
import { SCALE_GROUPS } from "../music/scales.ts";
import { useSession } from "../session/useSession.ts";
import type { TrackScale } from "../song/model.ts";
import { AppletFrame, PlayButton } from "./AppletFrame.tsx";
import type { Book, Demo } from "./book.ts";
import { ErrorMessage, HistoryButtons } from "./EditTools.tsx";
import { SCALE_GUIDES } from "../music/guides.ts";
import { FIRST_SCALE, readerScale, scaleName, scaleTypeOf, setReaderScale } from "./harmony.ts";
import { createScaleSong, useOneShot } from "./oneShot.ts";

/** The keys of the book: two octaves from the C below the first root. */
const KEYS = { from: 48, to: 72 };

/** The scales to offer first. */
const FIRST_CHOICES: readonly { scale: TrackScale; text: string }[] = [
  { scale: FIRST_SCALE, text: "serious" },
  { scale: { root: 0, type: "major" }, text: "bright" },
  { scale: { root: 9, type: "minor-pentatonic" }, text: "easy and strong" },
  { scale: { root: 0, type: "major-pentatonic" }, text: "easy and friendly" },
];

/** Show keys that the reader can play, with some of them marked. */
export function MarkedKeys(props: { marked: ReadonlySet<number>; root: number }): JSX.Element {
  const engine = useEngine();
  const [instrument] = useState(() => createInstrument("keys", "electric-piano"));
  const { pressed, press, release } = useHeldNotes((pitch) => startNote(engine, instrument, pitch));
  return <Keyboard {...KEYS} {...props} pressed={pressed} onPress={press} onRelease={release} />;
}

/** The two lists that choose a scale. */
export function ScaleChoice(props: {
  scale: TrackScale;
  onChange: (scale: TrackScale) => void;
}): JSX.Element {
  const { scale, onChange } = props;
  return (
    <>
      <RootChoice root={scale.root} onChange={(root) => onChange({ ...scale, root })} />
      <label className="ss-select">
        <span className="ss-select-label">Scale</span>
        <select
          className="ss-select-input"
          value={scale.type}
          onChange={(event) => onChange({ ...scale, type: event.currentTarget.value })}
        >
          {SCALE_GROUPS.map(({ name, scales }) => (
            <optgroup key={name} label={name}>
              {scales.map(({ id, name: type }) => (
                <option key={id} value={id}>
                  {type}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
    </>
  );
}

/** The list that chooses a home note. */
export function RootChoice(props: {
  root: number;
  label?: string;
  onChange: (root: number) => void;
}): JSX.Element {
  const { root, label = "Home note", onChange } = props;
  return (
    <label className="ss-select">
      <span className="ss-select-label">{label}</span>
      <select
        className="ss-select-input"
        value={root}
        onChange={(event) => onChange(Number(event.currentTarget.value))}
      >
        {NOTE_NAMES.map((name, index) => (
          <option key={name} value={index}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Show a scale on the keys, with its mood. */
function ScalePicture({ scale }: { scale: TrackScale }): JSX.Element {
  const { steps } = scaleTypeOf(scale);
  const notes = useMemo(() => steps.map((step) => (scale.root + step) % 12), [steps, scale.root]);
  const guide = SCALE_GUIDES[scale.type]!;
  return (
    <>
      <MarkedKeys marked={new Set(notes)} root={scale.root} />
      <p>
        <strong>{scaleName(scale)}</strong>: {notes.map((note) => NOTE_NAMES[note]).join(" ")}.{" "}
        {guide.mood}. {guide.use}
      </p>
    </>
  );
}

/** Let the reader see and hear any scale, without an effect on the song. */
export function ScaleExplorer({ demo }: { demo: Demo }): JSX.Element {
  const [scale, setScale] = useState(FIRST_SCALE);
  const { playingId, play, toggle } = useOneShot(demo);
  const songOf = (next: TrackScale) => createScaleSong(next.root, scaleTypeOf(next).steps);

  function choose(next: TrackScale): void {
    setScale(next);
    if (playingId !== null) play("scale", songOf(next));
  }

  return (
    <AppletFrame title="Look at a scale">
      <div className="ss-book-tools">
        <PlayButton
          isPlaying={playingId !== null}
          onToggle={() => toggle("scale", songOf(scale))}
        />
        <ScaleChoice scale={scale} onChange={choose} />
      </div>
      <ScalePicture scale={scale} />
    </AppletFrame>
  );
}

/** Let the reader choose the scale of the song. */
export function YourScale({ book, demo }: { book: Book; demo: Demo }): JSX.Element {
  const { session } = book;
  const { song } = useSession(session);
  const { playingId, play, toggle } = useOneShot(demo);
  const chosen = readerScale(song);
  const scale = chosen ?? FIRST_SCALE;
  const songOf = (next: TrackScale) => createScaleSong(next.root, scaleTypeOf(next).steps);

  function choose(next: TrackScale): void {
    if (session.send(setReaderScale(song, next, session.newId))) play("scale", songOf(next));
  }

  return (
    <AppletFrame title="Your scale" isOwnSong>
      <div className="ss-book-tools">
        <PlayButton
          isPlaying={playingId !== null}
          onToggle={() => toggle("scale", songOf(scale))}
        />
        <ScaleChoice scale={scale} onChange={choose} />
        <HistoryButtons session={session} />
      </div>
      <div className="ss-book-bars" role="group" aria-label="Good first choices">
        <span className="ss-select-label">Good first choices</span>
        {FIRST_CHOICES.map(({ scale: first, text }) => (
          <button
            key={scaleName(first)}
            type="button"
            className="ss-button"
            aria-pressed={chosen?.root === first.root && chosen.type === first.type}
            onClick={() => choose(first)}
          >
            {scaleName(first)} ({text})
          </button>
        ))}
      </div>
      <ScalePicture scale={scale} />
      <p className="ss-book-small">
        {chosen
          ? "Your song uses this scale. If you change it later, the notes you've already written stay where they are."
          : "You haven't chosen a scale yet. Until you do, the book assumes A minor."}
      </p>
      <ErrorMessage session={session} />
    </AppletFrame>
  );
}

/** Tell in one line which scale the reader's song has. */
export function ScaleLine({ scale }: { scale: TrackScale | null }): JSX.Element {
  return (
    <p className="ss-book-small">
      {scale
        ? `Your scale is ${scaleName(scale)}.`
        : "You haven't chosen a scale, so these are the notes of A minor."}{" "}
      You can change it in <a href="./notes.html">chapter 4</a>.
    </p>
  );
}
