// The two ways to show the tracks: one below the other, or all in one roll.
//
// A drag makes a new song at each step. The parts here are memoized, so that a step
// renders only the track that it changes.

import { memo } from "react";
import type { JSX } from "react";
import type { Instrument } from "../instruments/model.ts";
import type { Player } from "../player/player.ts";
import type { SongCommand } from "../song/commands.ts";
import type { Section, Song, Track } from "../song/model.ts";
import { instrumentOf } from "../song/query.ts";
import type { NoteRef } from "./edits.ts";
import { BarRuler } from "./BarRuler.tsx";
import type { BarRange, GridId } from "./geometry.ts";
import { PianoRoll } from "./PianoRoll.tsx";
import type { FramePreview, Tool } from "./PianoRoll.tsx";
import { Playhead } from "./Playhead.tsx";
import { TrackHeader } from "./TrackHeader.tsx";
import { TrackStrip } from "./TrackStrip.tsx";

/** Properties of both views. The functions must keep their identity between renders. */
export interface TrackViewProps {
  song: Song;
  player: Player;
  /** The track that the user edits. It is in the song. */
  activeTrackId: string;
  lockedTrackIds: readonly string[];
  range: BarRange;
  grid: GridId;
  tool: Tool;
  selection: readonly NoteRef[];
  preview: FramePreview | null;
  markedNoteKeys?: ReadonlySet<string>;
  showMix: boolean;
  showOrder: boolean;
  onSelectTrack: (trackId: string) => void;
  onSelectNotes: (refs: NoteRef[]) => void;
  onCommand: (command: SongCommand) => void;
  onEdit: (commands: SongCommand[], gesture: string) => void;
  onPreviewNote: (pitch: number) => void;
  /** Called with the track on which the user pressed the frame. */
  onFrameClick: (placementId: string, trackId: string) => void;
  newId: () => string;
}

/** Show each track in its own row. Only the active one has a roll. */
export function StackedView(props: TrackViewProps): JSX.Element {
  const { song, player, activeTrackId, range, preview, markedNoteKeys, onFrameClick } = props;
  return (
    <div className="ss-song-editor-stacked">
      <BarRuler range={range} />
      {song.tracks.map((track) => {
        const isActive = track.id === activeTrackId;
        return (
          <div key={track.id} className={isActive ? "ss-track-row is-selected" : "ss-track-row"}>
            <ViewHeader view={props} track={track} />
            {isActive ? (
              <ActiveRoll {...props} />
            ) : (
              <StripOfTrack
                song={song}
                trackId={track.id}
                player={player}
                range={range}
                preview={preview}
                markedNoteKeys={markedNoteKeys}
                onFrameClick={onFrameClick}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Show one roll for the active track, with the notes of the others behind it. */
export function SharedView(props: TrackViewProps): JSX.Element {
  return (
    <div className="ss-song-editor-shared">
      <div className="ss-song-editor-headers">
        {props.song.tracks.map((track) => (
          <ViewHeader key={track.id} view={props} track={track} />
        ))}
      </div>
      <BarRuler range={props.range} />
      <ActiveRoll {...props} showGhosts />
    </div>
  );
}

/** Give a header the values that it needs from the view. */
function ViewHeader({ view, track }: { view: TrackViewProps; track: Track }): JSX.Element {
  const { song, activeTrackId, lockedTrackIds, showMix, showOrder } = view;
  return (
    <HeaderOfTrack
      track={track}
      instrument={instrumentOf(song, track)}
      index={song.tracks.indexOf(track)}
      count={song.tracks.length}
      selected={track.id === activeTrackId}
      locked={lockedTrackIds.includes(track.id)}
      showMix={showMix}
      showOrder={showOrder}
      onSelectTrack={view.onSelectTrack}
      onCommand={view.onCommand}
    />
  );
}

/** Properties of `HeaderOfTrack`. */
interface HeaderOfTrackProps
  extends Pick<TrackViewProps, "showMix" | "showOrder" | "onSelectTrack" | "onCommand"> {
  track: Track;
  instrument: Instrument;
  index: number;
  count: number;
  selected: boolean;
  locked: boolean;
}

/** Show the header of a track. It makes `onSelect` here, where it cannot break the memo. */
const HeaderOfTrack = memo(function HeaderOfTrack(props: HeaderOfTrackProps): JSX.Element {
  const { onSelectTrack, ...headerProps } = props;
  return <TrackHeader {...headerProps} onSelect={() => onSelectTrack(props.track.id)} />;
});

/** From this number of visible bars down, there is space for larger notes. */
const FEW_BARS = 2;

/** Give the height of one pitch in pixels. */
function rowHeightFor({ from, to }: BarRange): number {
  return to - from <= FEW_BARS ? 20 : 14;
}

/** Properties of `ActiveRoll`. */
interface ActiveRollProps extends TrackViewProps {
  /** Show the notes of the other tracks too. Default false. */
  showGhosts?: boolean;
}

/** Show the roll of the active track. */
const ActiveRoll = memo(function ActiveRoll(props: ActiveRollProps): JSX.Element {
  const { song, player, range, activeTrackId, onFrameClick, showGhosts = false } = props;
  return (
    <PianoRoll
      song={song}
      trackId={activeTrackId}
      range={range}
      grid={props.grid}
      tool={props.tool}
      rowHeight={rowHeightFor(range)}
      selection={props.selection}
      onSelect={props.onSelectNotes}
      onEdit={props.onEdit}
      onPreviewNote={props.onPreviewNote}
      onFrameClick={(placementId) => onFrameClick(placementId, activeTrackId)}
      ghostTrackIds={showGhosts ? song.tracks.map(({ id }) => id) : undefined}
      markedNoteKeys={props.markedNoteKeys}
      preview={props.preview}
      playhead={<Playhead player={player} range={range} song={song} />}
      newId={props.newId}
      readOnly={props.lockedTrackIds.includes(activeTrackId)}
    />
  );
});

/** Properties of `StripOfTrack`. */
interface StripOfTrackProps
  extends Pick<
    TrackViewProps,
    "song" | "player" | "range" | "preview" | "markedNoteKeys" | "onFrameClick"
  > {
  trackId: string;
}

/** Show the strip of a track. A song that differs only in other tracks is no reason to render. */
const StripOfTrack = memo(function StripOfTrack(props: StripOfTrackProps): JSX.Element {
  const { song, trackId, player, range, onFrameClick } = props;
  return (
    <TrackStrip
      song={song}
      trackId={trackId}
      range={range}
      onFrameClick={(placementId) => onFrameClick(placementId, trackId)}
      preview={props.preview}
      markedNoteKeys={props.markedNoteKeys}
      playhead={<Playhead player={player} range={range} song={song} />}
    />
  );
}, hasSameStrip);

/** Tell if two sets of properties give the same strip. */
function hasSameStrip(before: StripOfTrackProps, after: StripOfTrackProps): boolean {
  const { song, ...others } = after;
  const keys = Object.keys({ ...before, ...others }) as (keyof StripOfTrackProps)[];
  return (
    keys.every((key) => key === "song" || before[key] === after[key]) &&
    looksSameOnTrack(before.song, song, after.trackId)
  );
}

/** Tell if two songs are the same in all that a strip of this track shows. */
function looksSameOnTrack(a: Song, b: Song, trackId: string): boolean {
  // Commands keep the identity of the parts that they do not change.
  const trackOf = (song: Song) => song.tracks.find(({ id }) => id === trackId);
  return (
    a === b ||
    (a.beatsPerBar === b.beatsPerBar &&
      a.placements === b.placements &&
      trackOf(a) === trackOf(b) &&
      a.sections.length === b.sections.length &&
      a.sections.every((section, index) => isSameOnTrack(section, b.sections[index], trackId)))
  );
}

/** Tell if two sections are the same, apart from their notes on other tracks. */
function isSameOnTrack(a: Section, b: Section | undefined, trackId: string): boolean {
  if (a === b) return true;
  const partOf = (section: Section) => section.parts.find((part) => part.trackId === trackId);
  return (
    b !== undefined &&
    a.id === b.id &&
    a.name === b.name &&
    a.color === b.color &&
    a.bars === b.bars &&
    partOf(a) === partOf(b)
  );
}
