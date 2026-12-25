// One track of the song tab: its controls, its sections and its notes.
//
// A drag makes a new song at each step. The parts here are memoized, so that a step
// renders only the track that it changes.

import { memo, useMemo } from "react";
import type { JSX, PointerEvent as ReactPointerEvent } from "react";
import type { Player } from "../player/player.ts";
import type { InstrumentTarget } from "../session/actions.ts";
import type { Session, SessionState } from "../session/session.ts";
import type { Section, Song } from "../song/model.ts";
import { barTicks } from "../song/query.ts";
import type { FlatNote } from "../song/query.ts";
import { ChordEditor } from "./ChordEditor.tsx";
import type { ChordDrop } from "./chordDrop.ts";
import { noteHint } from "./chordFacts.ts";
import type { FoundNote } from "./ChordFinder.tsx";
import { ChordNames } from "./ChordMarks.tsx";
import { DropPreview } from "./DropPreview.tsx";
import type { BarRange } from "./geometry.ts";
import { PianoRoll } from "./PianoRoll.tsx";
import { Playhead } from "./Playhead.tsx";
import { DRAWN_VELOCITY } from "./rollDrags.ts";
import type { SectionDrop } from "./sectionDrag.ts";
import { SectionLane } from "./SectionLane.tsx";
import { TrackControls } from "./TrackControls.tsx";
import { TrackStrip } from "./TrackStrip.tsx";
import { cssVariables, drumRows, isChordTrack, spanPercent } from "./trackView.ts";
import type { MoveMark } from "./useTrackDrag.ts";

/** A menu that a right click opened, at a place in pixels of the window. */
export interface OpenMenu {
  kind: "track" | "section";
  position: { x: number; y: number };
}

/** Properties of `TrackRow`. The functions must keep their identity between renders. */
export interface TrackRowProps {
  session: Session;
  player: Player;
  song: Song;
  trackId: string;
  /** The visible bars. */
  range: BarRange;
  isSelected: boolean;
  /** The state for the roll of the open track; null for each other track. */
  rollState: SessionState | null;
  /** The selected copy of a section, on this or another track. */
  placementId: string | null;
  /** The present drag of a section, if it touches this track. */
  drop: SectionDrop | null;
  /** Show on this track what the drag does. */
  showDropLabel: boolean;
  /** The present drag of a chord, if a release would change this track. */
  chordDrop: ChordDrop | null;
  /** The name of that chord. */
  chordDropName: string;
  /** The user asks for the chords with a note. */
  onFind: (note: FoundNote) => void;
  onHint: (hint: string | null) => void;
  /** What the row shows while the user drags a track. */
  moveMark: MoveMark;
  /** Start to drag this track to another place. */
  onGrip: (event: ReactPointerEvent, trackId: string) => void;
  onDrop: (drop: SectionDrop | null) => void;
  onMenu: (menu: OpenMenu) => void;
  onNewInstrument: (target: InstrumentTarget) => void;
}

/** Show one track. Only the open one has a roll. */
export const TrackRow = memo(function TrackRow(props: TrackRowProps): JSX.Element | null {
  const { session, player, song, trackId, range, isSelected, rollState, drop, onMenu } = props;
  const markedNoteKeys = useMemo(() => coveredKeys(drop), [drop]);
  const markedBars = useMemo(() => coveredBars(drop, trackId), [drop, trackId]);
  const track = song.tracks.find(({ id }) => id === trackId);
  if (!track) return null;
  const isOpen = rollState !== null;
  const classes = ["ss-track-row"];
  if (isSelected) classes.push("is-selected");
  if (isOpen) classes.push("is-open");
  if (props.moveMark) classes.push(`is-${props.moveMark}`);

  /** Open an instrument of this track on its own tab. */
  function editInstrument(instrumentId: string): void {
    session.selectInstrument(instrumentId);
    session.setTab("instruments");
  }

  return (
    <div className={classes.join(" ")} data-track-row={trackId}>
      <TrackControls
        song={song}
        track={track}
        selected={isSelected}
        open={isOpen}
        onSelect={() => session.selectTrack(trackId)}
        onOpen={() => session.openTrack(trackId)}
        onClose={session.closeTrack}
        onGrip={(event) => props.onGrip(event, trackId)}
        onCommand={(command) => session.send(command)}
        onEditInstrument={editInstrument}
        onNewInstrument={props.onNewInstrument}
        onMenu={(position) => onMenu({ kind: "track", position })}
      />
      <div className="ss-track-row-music">
        <SectionLane
          session={session}
          song={song}
          trackId={trackId}
          range={range}
          selectedId={props.placementId}
          drop={drop}
          onDrop={props.onDrop}
          onMenu={(position) => onMenu({ kind: "section", position })}
        />
        {rollState && track.chords ? (
          <ChordEditor
            session={session}
            song={song}
            track={track}
            state={rollState}
            markedBars={markedBars}
            playhead={<Playhead player={player} range={range} song={song} />}
          />
        ) : rollState ? (
          <RollOfTrack
            session={session}
            player={player}
            song={song}
            trackId={trackId}
            state={rollState}
            markedNoteKeys={markedNoteKeys}
            chordDrop={props.chordDrop}
            onFind={props.onFind}
            onHint={props.onHint}
          />
        ) : (
          <StripOfTrack
            session={session}
            player={player}
            song={song}
            trackId={trackId}
            range={range}
            markedNoteKeys={markedNoteKeys}
            markedBars={markedBars}
          />
        )}
        {props.chordDrop && !(props.chordDrop.kind === "notes" && props.chordDrop.isExact) && (
          <div className="ss-track-row-preview">
            <ChordDropMark
              drop={props.chordDrop}
              name={props.chordDropName}
              song={song}
              range={range}
            />
          </div>
        )}
        {drop && (
          <div className="ss-track-row-preview">
            <DropPreview
              drop={drop}
              song={song}
              trackId={trackId}
              range={range}
              showLabel={props.showDropLabel}
            />
          </div>
        )}
      </div>
    </div>
  );
}, hasSameRow);

/** Mark the bar that a chord would go to, with the name of the chord. */
export function ChordDropMark(props: {
  drop: ChordDrop;
  name: string;
  song: Song;
  range: BarRange;
}): JSX.Element {
  const { drop, name, song, range } = props;
  const ticks = barTicks(song);
  const start = drop.kind === "notes" ? drop.start : drop.bar * ticks;
  const { left, width } = spanPercent(start, ticks, range, song);
  return (
    <div
      className="ss-drop-preview"
      data-testid="chord-drop"
      style={cssVariables({ "--ss-x": `${left}%`, "--ss-w": `${width}%` })}
    >
      <span className="ss-drop-preview-label">{name}</span>
    </div>
  );
}

/** Give the keys of the notes that a drop would replace; undefined if there are none. */
function coveredKeys(drop: SectionDrop | null): ReadonlySet<string> | undefined {
  // Without a new empty set, a drag that covers nothing does not render the notes.
  if (!drop || drop.covered.length === 0) return undefined;
  return new Set(drop.covered.map(({ key }) => key));
}

/** No bars, always the same object, so that it does not cause a render. */
const NO_BARS: readonly number[] = [];

/** Give the bars of a track with a chord that a drop would replace. */
function coveredBars(drop: SectionDrop | null, trackId: string): readonly number[] {
  const covered = drop?.coveredChords.filter((chord) => chord.trackId === trackId) ?? [];
  return covered.length > 0 ? covered.map(({ bar }) => bar) : NO_BARS;
}

/** From this number of visible bars down, there is space for larger notes. */
const FEW_BARS = 2;

/** Give the height of one pitch in pixels. */
function rowHeightFor({ from, to }: BarRange): number {
  return to - from <= FEW_BARS ? 20 : 14;
}

/** Height of one drum in pixels. */
const DRUM_ROW_HEIGHT = 28;

/** What the roll and the strip of a track both need. */
interface TrackNotesProps {
  session: Session;
  player: Player;
  song: Song;
  trackId: string;
  markedNoteKeys: ReadonlySet<string> | undefined;
}

/** Properties of `RollOfTrack`. */
interface RollOfTrackProps
  extends TrackNotesProps,
    Pick<TrackRowProps, "chordDrop" | "onFind" | "onHint"> {
  state: SessionState;
}

/** Show the roll of the open track, connected to the session. */
function RollOfTrack(props: RollOfTrackProps): JSX.Element {
  const { session, player, song, trackId, state, markedNoteKeys, chordDrop, onFind, onHint } = props;
  const { range } = state;
  const previewNotes = useMemo(() => notesOfDrop(chordDrop), [chordDrop]);
  const overlays = song.tracks.find(({ id }) => id === trackId)?.overlays;
  return (
    <>
      {overlays
        ?.filter((id) => isChordTrack(song, id))
        .map((id) => <ChordNames key={id} song={song} trackId={id} range={range} />)}
      <PianoRoll
        song={song}
        trackId={trackId}
        range={range}
        grid={state.grid}
        tool={state.tool}
        chord={state.chord}
        rowHeight={drumRows(song, trackId) ? DRUM_ROW_HEIGHT : rowHeightFor(range)}
        selection={state.notes}
        onSelect={session.selectNotes}
        onEdit={session.send}
        finder={{
          onHover: (place) =>
            onHint(place && noteHint(song, trackId, place.bar, place.pitch)),
          onPress: (place, position) => onFind({ ...place, trackId, position }),
        }}
        previewNotes={previewNotes}
        onPreviewNote={session.previewNote}
        ghostTrackIds={overlays}
        markedNoteKeys={markedNoteKeys}
        playhead={<Playhead player={player} range={range} song={song} />}
        newId={session.newId}
      />
    </>
  );
}

/** Make the notes of a chord that is above the open roll. */
function notesOfDrop(drop: ChordDrop | null): FlatNote[] | undefined {
  if (drop?.kind !== "notes" || !drop.isExact) return undefined;
  const { trackId, start, length, pitches } = drop;
  return pitches.map((pitch) => ({
    key: `drop ${pitch}`,
    noteId: `drop ${pitch}`,
    trackId,
    placementId: null,
    sectionId: null,
    pitch,
    start,
    length,
    velocity: DRAWN_VELOCITY,
  }));
}

/** Properties of `StripOfTrack`. */
interface StripOfTrackProps extends TrackNotesProps {
  range: BarRange;
  markedBars: readonly number[];
}

/** Show the strip of a track. A press on it opens the track, which then has the roll. */
const StripOfTrack = memo(function StripOfTrack(props: StripOfTrackProps): JSX.Element {
  const { session, player, song, trackId, range, markedNoteKeys } = props;
  return (
    <div className="ss-track-row-strip" onPointerDown={() => session.openTrack(trackId)}>
      {isChordTrack(song, trackId) && (
        <ChordNames song={song} trackId={trackId} range={range} markedBars={props.markedBars} />
      )}
      <TrackStrip
        song={song}
        trackId={trackId}
        range={range}
        markedNoteKeys={markedNoteKeys}
        playhead={<Playhead player={player} range={range} song={song} />}
      />
    </div>
  );
}, hasSameStrip);

/** Tell if two sets of properties give the same row. */
function hasSameRow(before: TrackRowProps, after: TrackRowProps): boolean {
  if (!isSameExceptSong(before, after)) return false;
  // The roll calculates its edits from the whole song, so it must always have the last one.
  if (after.rollState) return before.song === after.song;
  return looksSameInRow(before.song, after.song, after.trackId);
}

/** Tell if two sets of properties give the same strip. */
function hasSameStrip(before: StripOfTrackProps, after: StripOfTrackProps): boolean {
  return (
    isSameExceptSong(before, after) && looksSameOnTrack(before.song, after.song, after.trackId)
  );
}

/** Tell if all properties are the same, apart from the song. */
function isSameExceptSong<Props extends { song: Song }>(before: Props, after: Props): boolean {
  const keys = Object.keys({ ...before, ...after }) as (keyof Props)[];
  return keys.every((key) => key === "song" || before[key] === after[key]);
}

/**
 * Tell if two songs are the same for the controls and the lane of a track. The lane
 * needs more than it shows: a drag of a section also replaces notes on the other tracks
 * of that section.
 */
function looksSameInRow(a: Song, b: Song, trackId: string): boolean {
  if (a === b) return true;
  return (
    a.bars === b.bars &&
    looksSameOnTrack(a, b, trackId) &&
    a.tracks.length === b.tracks.length &&
    a.tracks.every((track, index) => {
      const other = b.tracks[index];
      return track === other || (track.id === other?.id && !shareSection(b, track.id, trackId));
    })
  );
}

/** Tell if two songs are the same in all that a strip of this track shows. */
function looksSameOnTrack(a: Song, b: Song, trackId: string): boolean {
  // Commands keep the identity of the parts that they do not change.
  const trackOf = (song: Song) => song.tracks.find(({ id }) => id === trackId);
  return (
    a === b ||
    (a.beatsPerBar === b.beatsPerBar &&
      a.instruments === b.instruments &&
      a.placements === b.placements &&
      trackOf(a) === trackOf(b) &&
      a.sections.length === b.sections.length &&
      a.sections.every((section, index) => isSameOnTrack(section, b.sections[index], trackId)))
  );
}

/** Tell if two sections are the same, apart from their notes on other tracks. */
function isSameOnTrack(a: Section, b: Section | undefined, trackId: string): boolean {
  if (a === b) return true;
  return (
    b !== undefined &&
    a.id === b.id &&
    a.name === b.name &&
    a.color === b.color &&
    a.bars === b.bars &&
    a.parts.length === b.parts.length &&
    a.parts.every((part, index) => {
      const other = b.parts[index];
      return part === other || (part.trackId === other?.trackId && part.trackId !== trackId);
    })
  );
}

/** Tell if a section has a part on both tracks. */
function shareSection(song: Song, trackIdA: string, trackIdB: string): boolean {
  return song.sections.some(({ parts }) =>
    [trackIdA, trackIdB].every((id) => parts.some(({ trackId }) => trackId === id)),
  );
}
