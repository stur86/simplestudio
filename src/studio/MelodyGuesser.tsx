// The melody guesser: turns a recording of one voice into notes, and adds them to a track. The
// user sees and hears the result before it changes the song.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { JSX } from "react";
import { useEngine } from "../applets/EngineContext.tsx";
import { GRIDS } from "../editor/geometry.ts";
import type { GridId } from "../editor/geometry.ts";
import { numberedName } from "../editor/labels.ts";
import { notesOfTrack } from "../editor/trackView.ts";
import { cleanMelody, guessScale, guessTempo, heardInTicks, tuneNotes } from "../melody/cleanMelody.ts";
import { findNotes } from "../melody/heardNotes.ts";
import type { HeardNote } from "../melody/heardNotes.ts";
import { trackPitch } from "../melody/pitchTrack.ts";
import type { Recording, SoundInput } from "../melody/soundInput.ts";
import { NOTE_NAMES } from "../music/notes.ts";
import { SCALE_GROUPS, scaleName } from "../music/scales.ts";
import type { KeyScale } from "../music/scales.ts";
import type { Session } from "../session/session.ts";
import { refsAfterPaste } from "../session/songFacts.ts";
import { useSession } from "../session/useSession.ts";
import type { SongCommand } from "../song/commands.ts";
import { SONG_LIMITS } from "../song/model.ts";
import { barTicks } from "../song/query.ts";
import { CommitField } from "../ui/CommitField.tsx";
import { FloatingPanel } from "../ui/FloatingPanel.tsx";
import { createMelodyDraft, DRAFT_TRACK } from "./melodyDraft.ts";
import type { MelodyDraft } from "./melodyDraft.ts";
import { MelodyEditor } from "./MelodyEditor.tsx";

/** The longest recording in seconds. The search takes more time for a longer one. */
const LONGEST = 60;
/** Larger files are not one melody, and can fill the memory. In bytes. */
const LARGEST_FILE = 50_000_000;

/** What the user can do with the scale: guess it, not use one, or choose one. */
type ScaleChoice = "guess" | "none" | KeyScale;

/** What the source of the melody does now. */
type Source =
  | { kind: "empty" }
  /** The browser asks the user for the microphone. */
  | { kind: "asking" }
  | { kind: "recording"; seconds: number }
  | { kind: "listening" }
  | { kind: "failed"; text: string }
  /** The notes have a correct tuning. */
  | { kind: "done"; notes: readonly HeardNote[] };

/** Properties of `MelodyGuesser`. */
export interface MelodyGuesserProps {
  session: Session;
  soundInput: SoundInput;
  /** The first place of the window, in pixels. */
  position: { x: number; y: number };
  onClose: () => void;
}

/** Let the user record a melody or choose a file, correct the result and add it to the song. */
export function MelodyGuesser({ session, soundInput, position, onClose }: MelodyGuesserProps): JSX.Element {
  const { song } = useSession(session);
  const [scaleChoice, setScaleChoice] = useState<ScaleChoice>("guess");
  const [grid, setGrid] = useState<GridId | "none">("1/8");
  const [simplify, setSimplify] = useState(true);
  // Null until the user or the guess changes it.
  const [ownTempo, setTempo] = useState<number | null>(null);
  const tempo = ownTempo ?? song.tempo;
  const { source, soundUrl, open, record, stop } = useRecording(soundInput, () => setTempo(null));
  const draft = useDraft();

  const heard = source.kind === "done" ? source.notes : null;
  const guessed = useMemo(() => heard && guessScale(heard), [heard]);
  const scale = scaleChoice === "guess" ? guessed : scaleChoice === "none" ? null : scaleChoice;
  const options = useMemo(
    () => ({ tempo, scale, simplify, grid: grid === "none" ? null : GRIDS[grid] }),
    [tempo, scale, simplify, grid],
  );
  const lines = useMemo(() => heard && heardInTicks(heard, options), [heard, options]);
  const { beatsPerBar } = song;
  // Before the browser draws, so that the notes of an older recording do not show.
  useLayoutEffect(() => {
    if (!draft || !heard) return;
    const made = { source: heard, notes: cleanMelody(heard, options), scale };
    draft.show(made, { tempo: song.tempo, beatsPerBar });
    // Without a grid, edits still need one. This is the smallest.
    draft.session.setGrid(grid === "none" ? "1/16" : grid);
  }, [draft, heard, options, scale, song.tempo, beatsPerBar, grid]);
  const isBusy = source.kind === "asking" || source.kind === "listening";

  /** Use another tempo, if it is one. */
  function changeTempo(text: string): void {
    const next = Number(text);
    const { min, max } = SONG_LIMITS.tempo;
    if (text.trim() !== "" && Number.isFinite(next)) setTempo(Math.min(max, Math.max(min, Math.round(next))));
  }

  return (
    <FloatingPanel title="Melody guesser" position={position} isSmall onClose={onClose}>
      <div className="ss-melody">
        <p>Sing, hum or play one note at a time. The recording stays on this computer.</p>
        <div className="ss-melody-line">
          {source.kind === "recording" ? (
            <button type="button" className="ss-button is-recording" onClick={stop}>
              Stop ({source.seconds} s)
            </button>
          ) : (
            <button
              type="button"
              className="ss-button"
              disabled={!soundInput.canRecord || isBusy}
              title={soundInput.canRecord ? undefined : "The browser permits a microphone only with HTTPS or on localhost"}
              onClick={() => {
                draft?.player.stop();
                record();
              }}
            >
              Record
            </button>
          )}
          <FileButton disabled={isBusy || source.kind === "recording"} onFile={open} />
          {soundUrl !== null && <audio controls src={soundUrl} aria-label="The recording" />}
        </div>
        <SourceText source={source} canRecord={soundInput.canRecord} />

        {draft && heard && lines && heard.length > 0 && (
          <>
            <MelodyEditor
              draft={draft}
              heard={lines}
              onPlay={() => session.getState().isPlaying && session.togglePlay()}
              settings={
                <>
                  <div className="ss-melody-line">
                    <ScaleSelects choice={scaleChoice} guessed={guessed} onChange={setScaleChoice} />
                    <label>
                      Snap to
                      <select
                        className="ss-select-input"
                        aria-label="Snap to durations"
                        value={grid}
                        onChange={(event) => setGrid(event.currentTarget.value as GridId | "none")}
                      >
                        <option value="none">No grid</option>
                        {Object.keys(GRIDS).map((id) => (
                          <option key={id} value={id}>
                            {id}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label title="Join notes that are probably one note, and remove very short ones">
                      <input type="checkbox" checked={simplify} onChange={(event) => setSimplify(event.currentTarget.checked)} />
                      Simplify
                    </label>
                  </div>
                  <div className="ss-melody-line">
                    <CommitField
                      label="Tempo of the recording"
                      type="number"
                      min={SONG_LIMITS.tempo.min}
                      max={SONG_LIMITS.tempo.max}
                      value={String(tempo)}
                      onCommit={changeTempo}
                    />
                    <button type="button" className="ss-button" onClick={() => setTempo(guessTempo(heard, song.tempo))}>
                      Guess tempo
                    </button>
                    <span className="ss-melody-hint">
                      These settings make the notes again. If you corrected notes, Undo gives them back.
                    </span>
                  </div>
                </>
              }
            />
            <div className="ss-melody-line">
              <AddToTrack session={session} draft={draft} />
            </div>
          </>
        )}
      </div>
    </FloatingPanel>
  );
}

/** Make a draft that lives as long as the component. Null until the first effect. */
function useDraft(): MelodyDraft | null {
  const engine = useEngine();
  const [draft, setDraft] = useState<MelodyDraft | null>(null);
  // Not in the state from the start, because strict mode runs the cleanup one time too many.
  useEffect(() => {
    const made = createMelodyDraft(engine);
    setDraft(made);
    return () => made.dispose();
  }, [engine]);
  return draft;
}

/** Record or open a sound, and find the notes in it. The microphone goes off with the component. */
function useRecording(soundInput: SoundInput, onNew: () => void) {
  const [source, setSource] = useState<Source>({ kind: "empty" });
  const [soundUrl, setSoundUrl] = useState<string | null>(null);
  const recording = useRef<Recording | null>(null);
  /** The number of the newest work. The results of older work do not count. */
  const work = useRef(0);

  useEffect(
    () => () => {
      work.current++;
      recording.current?.cancel();
      recording.current = null;
    },
    [],
  );
  useEffect(() => () => void (soundUrl !== null && URL.revokeObjectURL(soundUrl)), [soundUrl]);

  /** Find the notes in a sound file. */
  async function open(file: Blob): Promise<void> {
    const own = ++work.current;
    if (file.size > LARGEST_FILE) {
      setSource({ kind: "failed", text: "This file is too large. Use a short recording of one melody." });
      return;
    }
    setSource({ kind: "listening" });
    setSoundUrl(null);
    try {
      const sound = await soundInput.read(file, LONGEST);
      const frames = await trackPitch(sound, () => new Promise((resolve) => setTimeout(resolve)));
      if (own !== work.current) return;
      onNew();
      setSoundUrl(URL.createObjectURL(file));
      setSource({ kind: "done", notes: tuneNotes(findNotes(frames)) });
    } catch (error) {
      console.error("The sound file could not be read.", error);
      if (own === work.current) setSource({ kind: "failed", text: "The browser cannot read this file as sound." });
    }
  }

  /** Start the microphone. */
  async function record(): Promise<void> {
    const own = ++work.current;
    setSource({ kind: "asking" });
    try {
      const started = await soundInput.record();
      // The user can close the window while the browser asks.
      if (own !== work.current) {
        started.cancel();
        return;
      }
      recording.current = started;
      setSource({ kind: "recording", seconds: 0 });
    } catch (error) {
      console.error("The microphone did not start.", error);
      if (own !== work.current) return;
      setSource({ kind: "failed", text: "The microphone did not start. Permit it in the browser, or choose a file." });
    }
  }

  /** End the recording and find its notes. */
  async function stop(): Promise<void> {
    const ended = recording.current;
    if (!ended) return;
    recording.current = null;
    const own = ++work.current;
    setSource({ kind: "listening" });
    const file = await ended.stop();
    if (own === work.current) await open(file);
  }

  const seconds = source.kind === "recording" ? source.seconds : null;
  const latestStop = useRef(stop);
  latestStop.current = stop;
  useEffect(() => {
    if (seconds === null) return;
    if (seconds >= LONGEST) {
      void latestStop.current();
      return;
    }
    const timer = setTimeout(() => setSource({ kind: "recording", seconds: seconds + 1 }), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);

  return { source, soundUrl, open, record, stop };
}

/** Show the button that opens a sound file. */
function FileButton({ disabled, onFile }: { disabled: boolean; onFile: (file: File) => void }): JSX.Element {
  const field = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className="ss-button" disabled={disabled} onClick={() => field.current?.click()}>
        Choose audio file...
      </button>
      <input
        ref={field}
        type="file"
        accept="audio/*,video/webm,video/mp4"
        aria-label="Audio file"
        hidden
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          // Thus the same file can be chosen again.
          event.currentTarget.value = "";
          if (file) onFile(file);
        }}
      />
    </>
  );
}

/** Tell what happens with the source, or what the user must do. */
function SourceText({ source, canRecord }: { source: Source; canRecord: boolean }): JSX.Element | null {
  switch (source.kind) {
    case "empty":
      return canRecord ? null : (
        <p className="ss-melody-hint">The browser permits a microphone only with HTTPS or on localhost.</p>
      );
    case "asking":
      return <p role="alert">Permit the microphone in the browser.</p>;
    case "recording":
      return <p className="ss-melody-hint">A recording can be {LONGEST} seconds long.</p>;
    case "listening":
      return <p role="alert">Looking for notes...</p>;
    case "failed":
      return (
        <p role="alert" className="ss-melody-error">
          {source.text}
        </p>
      );
    case "done":
      return source.notes.length > 0 ? null : (
        <p role="alert" className="ss-melody-error">
          No clear notes were found. Use one voice or instrument, without other sounds.
        </p>
      );
  }
}

/** Properties of `ScaleSelects`. */
interface ScaleSelectsProps {
  choice: ScaleChoice;
  guessed: KeyScale | null;
  onChange: (choice: ScaleChoice) => void;
}

/** Let the user choose the scale, or let the program guess it. */
function ScaleSelects({ choice, guessed, onChange }: ScaleSelectsProps): JSX.Element {
  const chosen = typeof choice === "string" ? null : choice;
  return (
    <label>
      Scale
      <select
        className="ss-select-input"
        aria-label="Snap to scale"
        value={chosen?.type ?? (choice as string)}
        onChange={({ currentTarget: { value } }) => {
          if (value === "guess" || value === "none") onChange(value);
          else onChange({ root: chosen?.root ?? guessed?.root ?? 0, type: value });
        }}
      >
        <option value="guess">Guess{guessed && `: ${scaleName(guessed)}`}</option>
        <option value="none">No scale</option>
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
      {chosen && (
        <select
          className="ss-select-input"
          aria-label="Root of the scale of the melody"
          value={chosen.root}
          onChange={(event) => onChange({ ...chosen, root: Number(event.currentTarget.value) })}
        >
          {NOTE_NAMES.map((name, root) => (
            <option key={name} value={root}>
              {name}
            </option>
          ))}
        </select>
      )}
    </label>
  );
}

/** Let the user put the melody on a note track, from the start marker on. */
function AddToTrack({ session, draft }: { session: Session; draft: MelodyDraft }): JSX.Element {
  const { song, state } = useSession(session);
  const { song: draftSong } = useSession(draft.session);
  const melody = useMemo(() => notesOfTrack(draftSong, DRAFT_TRACK), [draftSong]);
  const [chosenId, setChosenId] = useState<string | null>(null);
  const noteTracks = song.tracks.filter((track) => !track.rows && !track.chords);
  const target =
    noteTracks.find(({ id }) => id === (chosenId ?? state.trackId)) ?? noteTracks[0] ?? null;
  // On another tab, the user would not see what changes.
  const isSongVisible = state.tab === "song";

  /** Add the notes in one undo step, with more bars if the song is too short. */
  function add(): void {
    if (!target) return;
    const end = state.startTick + Math.max(...melody.map(({ start, length }) => start + length));
    const bars = Math.min(SONG_LIMITS.bars.max, Math.max(song.bars, Math.ceil(end / barTicks(song))));
    const notes = melody
      .map(({ pitch, start, length, velocity }) => ({ pitch, start: state.startTick + start, length, velocity }))
      .filter(({ start }) => start < bars * barTicks(song))
      .map((note) => ({ ...note, id: session.newId() }));
    const commands: SongCommand[] = [
      ...(bars > song.bars ? [{ type: "setBars", bars } as const] : []),
      { type: "addNotes", trackId: target.id, notes },
    ];
    if (!session.send(commands)) return;
    // An open track, because the user can now change the selected notes.
    session.openTrack(target.id);
    session.selectNotes(refsAfterPaste(session.getSong(), commands));
    session.tell(`Added ${notes.length === 1 ? "1 note" : `${notes.length} notes`} to ${numberedName(song, target)}`);
  }

  return (
    <>
      <select
        className="ss-select-input"
        aria-label="Track for the melody"
        value={target?.id ?? ""}
        disabled={!target}
        onChange={(event) => setChosenId(event.currentTarget.value)}
      >
        {!target && <option value="">No note track</option>}
        {noteTracks.map((track) => (
          <option key={track.id} value={track.id}>
            {numberedName(song, track)}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="ss-button"
        title="The melody begins at the start marker of the song"
        disabled={!target || !isSongVisible || melody.length === 0}
        onClick={add}
      >
        Add to track
      </button>
      {!isSongVisible && <span className="ss-melody-hint">Open the Song tab to add the melody.</span>}
      {isSongVisible && !target && <span className="ss-melody-hint">Add a note track first.</span>}
    </>
  );
}
