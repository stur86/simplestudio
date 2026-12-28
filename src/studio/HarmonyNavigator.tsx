// The harmony navigator: finds scales and chords by mood and use, and by how they agree with each
// other and with a melody. The editor stays usable behind it.

import { useEffect, useMemo, useRef, useState } from "react";
import type { JSX, PointerEvent as ReactPointerEvent } from "react";
import { playChord, playMelody, playPitch, playScale } from "../applets/audition.ts";
import { useEngine } from "../applets/EngineContext.tsx";
import type { Engine } from "../engine/engine.ts";
import { notesOutside } from "../music/chordFinder.ts";
import { chordName } from "../music/chords.ts";
import type { KeyChord } from "../music/chords.ts";
import { CHORD_GUIDES, SCALE_GUIDES } from "../music/guides.ts";
import type { HarmonyTag } from "../music/guides.ts";
import { chordNotes, rankChords, rankScales } from "../music/harmonyRank.ts";
import { findHarmony } from "../music/harmonySearch.ts";
import type { MelodyNote } from "../music/melody.ts";
import { noteName } from "../music/notes.ts";
import { scaleName, scaleNotes } from "../music/scales.ts";
import type { KeyScale } from "../music/scales.ts";
import type { Session } from "../session/session.ts";
import { useSession } from "../session/useSession.ts";
import { FloatingPanel } from "../ui/FloatingPanel.tsx";
import { HarmonyList, notesText } from "./HarmonyList.tsx";
import { HarmonyRoll } from "./HarmonyRoll.tsx";
import { HarmonySongLink } from "./HarmonySongLink.tsx";
import { HarmonyFilters } from "./HarmonyTags.tsx";

/** Properties of `HarmonyNavigator`. */
export interface HarmonyNavigatorProps {
  session: Session;
  /** The first place of the window, in pixels. */
  position: { x: number; y: number };
  /** The user drags a chord to a track. */
  isDragging: boolean;
  /** Called for a press on a chord, which can begin a drag. */
  onGrip: (event: ReactPointerEvent, chord: KeyChord) => void;
  onClose: () => void;
}

/** The roots that a list shows. It has two, because all roots are useful only with a match. */
interface RootChoice {
  /** While there is nothing to compare with; null for all. */
  plain: number | null;
  /** While the rows have a match; null for all. */
  ranked: number | null;
}

/** Let the user look for scales and chords, hear them and use them in the song. */
export function HarmonyNavigator(props: HarmonyNavigatorProps): JSX.Element {
  const { session, position, isDragging, onGrip, onClose } = props;
  const { song, state } = useSession(session);
  const [query, setQuery] = useState("");
  const [tags, setTags] = useState<readonly HarmonyTag[]>([]);
  // The scale of the selected track is what the user works with now.
  const [scale, setScale] = useState<KeyScale | null>(
    () => song.tracks.find(({ id }) => id === state.trackId)?.scale ?? null,
  );
  const [chord, setChord] = useState<KeyChord | null>(null);
  const [melody, setMelody] = useState<readonly MelodyNote[]>([]);
  const [pointed, setPointed] = useState<number | null>(null);
  const [scaleRoots, setScaleRoots] = useState<RootChoice>({ plain: scale?.root ?? 0, ranked: null });
  const [chordRoots, setChordRoots] = useState<RootChoice>({ plain: scale?.root ?? 0, ranked: null });
  const hear = useExamples();

  const matches = useMemo(() => findHarmony({ query, tags }), [query, tags]);
  const scaleKey = chord || melody.length > 0 ? "ranked" : "plain";
  const chordKey = scale || melody.length > 0 ? "ranked" : "plain";
  const scaleRoot = scaleRoots[scaleKey];
  const chordRoot = chordRoots[chordKey];
  const scales = useMemo(
    () => rankScales(chord, melody, { types: matches.scales, root: scaleRoot }),
    [chord, melody, matches, scaleRoot],
  );
  const chords = useMemo(
    () => rankChords(scale, melody, { types: matches.chords, root: chordRoot }),
    [scale, melody, matches, chordRoot],
  );

  /** Select a scale and play it. */
  function chooseScale(next: KeyScale): void {
    setScale(next);
    hear((engine) => playScale(engine, next));
  }

  /** Select a chord and play it. */
  function chooseChord(next: KeyChord): void {
    setChord(next);
    hear((engine) => playChord(engine, next));
  }

  return (
    <FloatingPanel title="Harmony navigator" position={position} isDragging={isDragging} onClose={onClose}>
      <div className="ss-harmony">
        <HarmonyFilters query={query} tags={tags} onQuery={setQuery} onTags={setTags} />
        <div className="ss-harmony-legend">
          {scale && <Chosen kind="scale" name={scaleName(scale)} onClear={() => setScale(null)} />}
          {chord && <Chosen kind="chord" name={chordName(chord)} onClear={() => setChord(null)} />}
          <span className="ss-harmony-hint">{legendText(scale, chord, melody)}</span>
          <span className="ss-harmony-legend-end">
            <span className="ss-harmony-pitch">{pointed !== null && noteName(pointed)}</span>
            <button
              type="button"
              className="ss-button"
              disabled={melody.length === 0}
              onClick={() => hear((engine) => playMelody(engine, melody))}
            >
              Play melody
            </button>
            <button type="button" className="ss-button" disabled={melody.length === 0} onClick={() => setMelody([])}>
              Clear melody
            </button>
          </span>
        </div>
        <HarmonyRoll
          scale={scale ? scaleNotes(scale) : []}
          chord={chord ? chordNotes(chord) : []}
          melody={melody}
          onMelody={setMelody}
          onHear={(pitch) => hear((engine) => playPitch(engine, pitch))}
          onPoint={setPointed}
        />
        <div className="ss-harmony-columns">
          <HarmonyList
            kind="scale"
            hint={orderText(chord && chordName(chord), melody)}
            results={scales}
            root={scaleRoot}
            onRoot={(root) => setScaleRoots({ ...scaleRoots, [scaleKey]: root })}
            orderedBy={[chord, melody]}
            nameOf={scaleName}
            guideOf={({ type }) => SCALE_GUIDES[type]}
            selected={scale}
            onChoose={chooseScale}
          />
          <HarmonyList
            kind="chord"
            hint={orderText(scale && scaleName(scale), melody)}
            results={chords}
            root={chordRoot}
            onRoot={(root) => setChordRoots({ ...chordRoots, [chordKey]: root })}
            orderedBy={[scale, melody]}
            nameOf={chordName}
            guideOf={({ chord: { id } }) => CHORD_GUIDES[id]}
            selected={chord}
            onChoose={chooseChord}
            onGrip={onGrip}
          />
        </div>
        <HarmonySongLink session={session} scale={scale} />
      </div>
    </FloatingPanel>
  );
}

/** Give a function that plays an example. Each example silences the one before it. */
function useExamples(): (start: (engine: Engine) => () => void) => void {
  const engine = useEngine();
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);
  return (start) => {
    stop.current?.();
    stop.current = start(engine);
  };
}

/** Tell what decides the order of a list. */
function orderText(other: string | null, melody: readonly MelodyNote[]): string {
  const parts = [other, melody.length > 0 ? "melody" : null].filter((part) => part !== null);
  return parts.length === 0 ? "Most used first" : `Best for ${parts.join(" + ")}`;
}

/** Tell how the chord agrees with the scale, or what the user can do. */
function legendText(scale: KeyScale | null, chord: KeyChord | null, melody: readonly MelodyNote[]): string {
  if (scale && chord) {
    const outside = notesOutside(chord, scale);
    return outside.length === 0 ? "All notes of the chord are in the scale" : `Outside the scale: ${notesText(outside)}`;
  }
  return melody.length === 0 ? "Draw a melody to find what fits it" : "";
}

/** Properties of `Chosen`. */
interface ChosenProps {
  kind: "scale" | "chord";
  name: string;
  onClear: () => void;
}

/** Show the selected scale or chord in its colour of the roll. */
function Chosen({ kind, name, onClear }: ChosenProps): JSX.Element {
  return (
    <span className={`ss-harmony-chosen is-${kind}`}>
      {name}
      <button type="button" aria-label={`Clear the ${kind}`} title={`Clear the ${kind}`} onClick={onClear}>
        ×
      </button>
    </span>
  );
}
