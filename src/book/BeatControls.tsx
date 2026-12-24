// The applets about beats and tempo: one to play with, and one for the reader's song.

import { useEffect, useSyncExternalStore } from "react";
import type { JSX } from "react";
import { randomId } from "../editor/randomId.ts";
import { useSession } from "../session/useSession.ts";
import { SONG_LIMITS } from "../song/model.ts";
import type { BeatsPerBar } from "../song/model.ts";
import { songTicks } from "../song/query.ts";
import { Slider } from "../ui/Slider.tsx";
import { AppletFrame, PlayButton, useIsPlaying } from "./AppletFrame.tsx";
import { BEATS_CHOICES, changeBeats, createCountSong } from "./beats.ts";
import type { Book, Demo } from "./book.ts";
import { DrumRoll } from "./DrumRoll.tsx";
import { useQuestion } from "./Question.tsx";

/** The slider for the tempo. */
export function TempoSlider(props: {
  tempo: number;
  onChange: (tempo: number) => void;
}): JSX.Element {
  return (
    <Slider
      label="Tempo"
      min={SONG_LIMITS.tempo.min}
      max={SONG_LIMITS.tempo.max}
      value={props.tempo}
      format={(tempo) => `${Math.round(tempo)}`}
      onChange={(tempo) => props.onChange(Math.round(tempo))}
    />
  );
}

/** The buttons for the number of beats in a bar. */
function BeatsButtons(props: {
  beatsPerBar: BeatsPerBar;
  onChange: (beatsPerBar: BeatsPerBar) => void;
  disabled?: boolean;
}): JSX.Element {
  return (
    <div className="ss-book-bars" role="group" aria-label="Beats per bar">
      <span className="ss-select-label">Beats per bar</span>
      {BEATS_CHOICES.map((beats) => (
        <button
          key={beats}
          type="button"
          className="ss-button"
          aria-pressed={beats === props.beatsPerBar}
          disabled={props.disabled}
          onClick={() => props.onChange(beats)}
        >
          {beats}
        </button>
      ))}
    </div>
  );
}

/** Give a loop other beats. The player goes on with the new loop. */
function setCount({ store, player }: Demo, beatsPerBar: BeatsPerBar, tempo: number): void {
  const song = store.getSong();
  if (song.beatsPerBar === beatsPerBar) {
    if (song.tempo !== tempo) store.dispatch({ type: "setTempo", tempo });
    return;
  }
  const next = createCountSong(beatsPerBar, tempo);
  store.replaceSong(next);
  player.setLoop({ from: 0, to: songTicks(next) });
}

/** Show a loop that counts the beats. */
function CountRoll({ demo: { store, player } }: { demo: Demo }): JSX.Element {
  const song = useSyncExternalStore(store.subscribe, store.getSong);
  return (
    <DrumRoll
      player={player}
      song={song}
      trackId="drums"
      range={{ from: 0, to: song.bars }}
      grid="1/4"
      tool="select"
      selection={[]}
      onSelect={() => {}}
      onEdit={() => {}}
      newId={randomId}
      readOnly
    />
  );
}

/** Let the reader hear beats and tempo, without an effect on the song. */
export function BeatDemo({ demo }: { demo: Demo }): JSX.Element {
  const { store, player } = demo;
  const { tempo, beatsPerBar } = useSyncExternalStore(store.subscribe, store.getSong);
  const isPlaying = useIsPlaying(player);
  return (
    <AppletFrame title="Count the beat">
      <div className="ss-book-tools">
        <PlayButton
          isPlaying={isPlaying}
          onToggle={() => (isPlaying ? player.stop() : player.play())}
        />
        <BeatsButtons beatsPerBar={beatsPerBar} onChange={(beats) => setCount(demo, beats, tempo)} />
      </div>
      <TempoSlider tempo={tempo} onChange={(next) => setCount(demo, beatsPerBar, next)} />
      <CountRoll demo={demo} />
    </AppletFrame>
  );
}

/** Let the reader choose the beats and the tempo of the song. `demo` counts them. */
export function YourTempo({ book, demo }: { book: Book; demo: Demo }): JSX.Element {
  const { session } = book;
  const { song, state } = useSession(session);
  const { tempo, beatsPerBar } = song;
  const isPlaying = useIsPlaying(demo.player);
  const [ask, question] = useQuestion();
  const hasSections = song.sections.length > 0;

  // The song can also change in another way: with Undo, or on another page of the book.
  useEffect(() => setCount(demo, beatsPerBar, tempo), [demo, beatsPerBar, tempo]);

  /** Change the beats. Notes that do not fit do not go without a question. */
  function chooseBeats(beats: BeatsPerBar): void {
    if (beats === beatsPerBar) return;
    const { commands, lostNotes } = changeBeats(song, beats, session.newId);
    if (lostNotes === 0) {
      session.send(commands);
      return;
    }
    ask(`Shorter bars will remove ${lostNotes} of your notes. Continue?`, () => {
      session.send(changeBeats(session.getSong(), beats, session.newId).commands);
    });
  }

  return (
    <AppletFrame title="Your tempo" isOwnSong>
      <div className="ss-book-tools">
        <PlayButton
          label="Count me in"
          isPlaying={isPlaying}
          onToggle={() => (isPlaying ? demo.player.stop() : demo.player.play())}
        />
        <BeatsButtons beatsPerBar={beatsPerBar} onChange={chooseBeats} disabled={hasSections} />
        <button
          type="button"
          className="ss-button"
          disabled={!state.canUndo}
          onClick={session.undo}
        >
          Undo
        </button>
      </div>
      <TempoSlider tempo={tempo} onChange={(next) => session.send({ type: "setTempo", tempo: next })} />
      {question}
      {hasSections && (
        <p className="ss-book-small">
          The number of beats is fixed while your song has sections. To change it, first go back to a
          single loop in chapter 9.
        </p>
      )}
      {state.message?.isError && <p role="alert">{state.message.text}</p>}
    </AppletFrame>
  );
}
