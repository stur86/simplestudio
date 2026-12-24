// The whole song as a strip, and the choice of the bars that the views show.

import { memo, useRef } from "react";
import type { CSSProperties, JSX, ReactNode } from "react";
import type { Section, Song, Track } from "../song/model.ts";
import { barTicks, flattenSong } from "../song/query.ts";
import type { FlatNote } from "../song/query.ts";
import { SECTION_COLORS, trackColor } from "./colors.ts";
import { clampRange, tickToFraction } from "./geometry.ts";
import type { BarRange } from "./geometry.ts";
import { useMapDrag } from "./useMapDrag.ts";

/** Properties of `SongMap`. */
export interface SongMapProps {
  song: Song;
  /** The visible bars. The parent owns this. */
  range: BarRange;
  onRange: (range: BarRange) => void;
  playhead?: ReactNode;
}

/** Give CSS variables the type that React wants for `style`. */
function cssVariables(variables: Record<`--ss-${string}`, string | number>): CSSProperties {
  return variables as CSSProperties;
}

/** Give the CSS variables that put a span of ticks in its place in the whole song. */
function spanVariables(song: Song, start: number, length: number) {
  const wholeSong = { from: 0, to: song.bars };
  const left = tickToFraction(start, wholeSong, barTicks(song));
  const right = tickToFraction(start + length, wholeSong, barTicks(song));
  return { "--ss-x": `${left * 100}%`, "--ss-w": `${(right - left) * 100}%` };
}

/** Give the CSS variables that put a range of bars in its place in the whole song. */
function rangeVariables(song: Song, { from, to }: BarRange) {
  return spanVariables(song, from * barTicks(song), (to - from) * barTicks(song));
}

/** Make a function that gives the height of a pitch in a lane: 0 is lowest, 1 highest. */
function pitchScale(notes: readonly FlatNote[]): (pitch: number) => number {
  let low = Infinity;
  let high = -Infinity;
  for (const { pitch } of notes) {
    low = Math.min(low, pitch);
    high = Math.max(high, pitch);
  }
  // With only one pitch there is no scale, so the notes go in the middle.
  return (pitch) => (high === low ? 0.5 : (pitch - low) / (high - low));
}

/** Show the copies of one section on one track as blocks. */
function SectionBlocks({ song, section }: { song: Song; section: Section }): JSX.Element {
  const copies = song.placements.filter(({ sectionId }) => sectionId === section.id);
  return (
    <>
      {copies.map(({ id, bar }) => (
        <div
          key={id}
          className="ss-song-map-section"
          style={cssVariables({
            ...rangeVariables(song, { from: bar, to: bar + section.bars }),
            "--ss-section": SECTION_COLORS[section.color] ?? "currentColor",
          })}
        />
      ))}
    </>
  );
}

/** Show the sections and notes of one track. */
function TrackLane({ song, track }: { song: Song; track: Track }): JSX.Element {
  const sections = song.sections.filter(({ parts }) =>
    parts.some(({ trackId }) => trackId === track.id),
  );
  const notes = flattenSong(song).filter(({ trackId }) => trackId === track.id);
  const heightOf = pitchScale(notes);

  return (
    <div className="ss-song-map-lane" style={cssVariables({ "--ss-category": trackColor(song, track) })}>
      {sections.map((section) => (
        <SectionBlocks key={section.id} song={song} section={section} />
      ))}
      {notes.map(({ key, pitch, start, length }) => (
        <div
          key={key}
          className="ss-song-map-note"
          style={cssVariables({
            ...spanVariables(song, start, length),
            "--ss-pitch": heightOf(pitch),
          })}
        />
      ))}
    </div>
  );
}

/**
 * Show one lane for each track. Memoized, because a song can have thousands of
 * notes, and the playhead and drags render the map again many times.
 */
const TrackLanes = memo(function TrackLanes({ song }: { song: Song }): JSX.Element {
  return (
    // The notes have no text; the View menu is the way in for assistive technology.
    <div className="ss-song-map-lanes" aria-hidden="true">
      {song.tracks.map((track) => (
        <TrackLane key={track.id} song={song} track={track} />
      ))}
    </div>
  );
});

/** Properties of `MapButton`. */
interface MapButtonProps extends Pick<SongMapProps, "song" | "range" | "onRange"> {
  direction: -1 | 1;
}

/** Show the button at one end, which moves the view by half of its length. */
function MapButton({ song, range, onRange, direction }: MapButtonProps): JSX.Element {
  const step = direction * Math.max(1, Math.floor((range.to - range.from) / 2));
  const isAtEnd = direction < 0 ? range.from <= 0 : range.to >= song.bars;
  const label = direction < 0 ? "Earlier bars" : "Later bars";
  return (
    <button
      type="button"
      className="ss-button ss-song-map-button"
      aria-label={label}
      title={label}
      disabled={isAtEnd}
      onClick={() => onRange(clampRange({ from: range.from + step, to: range.to + step }, song.bars))}
    >
      <svg className="ss-song-map-arrow" viewBox="0 0 8 12" aria-hidden="true">
        <path d={direction < 0 ? "M6.5 1 1.5 6l5 5" : "M1.5 1l5 5-5 5"} />
      </svg>
    </button>
  );
}

/** With more marks than this, the texts would touch. */
const MAX_MARKS = 16;

/** Show the bar numbers of the whole song, with the time at which each bar starts. */
const MapRuler = memo(function MapRuler(props: Pick<Song, "bars" | "beatsPerBar" | "tempo">) {
  const { bars, beatsPerBar, tempo } = props;
  let step = 1;
  while (bars / step > MAX_MARKS) step *= 2;
  const marks = Array.from({ length: Math.ceil(bars / step) }, (_, index) => index * step);

  return (
    <div className="ss-song-map-ruler" aria-hidden="true">
      {marks.map((bar) => (
        <span
          key={bar}
          className="ss-song-map-mark"
          style={cssVariables({ "--ss-x": `${(bar / bars) * 100}%` })}
        >
          {bar + 1} <span className="ss-song-map-time">{timeText((bar * beatsPerBar * 60) / tempo)}</span>
        </span>
      ))}
    </div>
  );
});

/** Write a time as minutes and seconds, for example "1:05". */
function timeText(seconds: number): string {
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/** Show the whole song, and let the user choose the visible bars on it. */
export function SongMap(props: SongMapProps): JSX.Element {
  const { song, range, onRange, playhead } = props;
  const stripRef = useRef<HTMLDivElement>(null);
  const { selected, handlePointerDown } = useMapDrag(stripRef, { bars: song.bars, range, onRange });
  const isWhole = range.to - range.from >= song.bars;
  const markerClasses = ["ss-song-map-marker"];
  if (selected) markerClasses.push("is-dragging");
  if (!isWhole) markerClasses.push("is-movable");

  return (
    <div className="ss-song-map">
      <MapButton song={song} range={range} onRange={onRange} direction={-1} />
      <div className="ss-song-map-middle">
        <div
          ref={stripRef}
          className="ss-song-map-strip"
          data-testid="song-map"
          onPointerDown={handlePointerDown}
        >
          <TrackLanes song={song} />
          <div
            className={markerClasses.join(" ")}
            style={cssVariables(rangeVariables(song, selected ?? range))}
          />
          {playhead}
        </div>
        <MapRuler bars={song.bars} beatsPerBar={song.beatsPerBar} tempo={song.tempo} />
      </div>
      <MapButton song={song} range={range} onRange={onRange} direction={1} />
    </div>
  );
}
