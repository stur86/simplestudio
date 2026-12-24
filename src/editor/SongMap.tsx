// The song as a strip, and the choice of the bars that the views show. The strip shows a
// part of a long song; the buttons at its ends go to the other parts.

import { memo, useMemo, useRef, useState } from "react";
import type { JSX, ReactNode } from "react";
import type { Song } from "../song/model.ts";
import { clampRange, MAX_VISIBLE_BARS, revealRange } from "./geometry.ts";
import type { BarRange } from "./geometry.ts";
import { MapPicture } from "./MapPicture.tsx";
import { cssVariables } from "./trackView.ts";
import { useMapDrag } from "./useMapDrag.ts";

/** Properties of `SongMap`. */
export interface SongMapProps {
  song: Song;
  /** The visible bars. The parent owns this. */
  range: BarRange;
  onRange: (range: BarRange) => void;
  /** Make the playhead for the bars that the map shows. */
  renderPlayhead?: (shown: BarRange) => ReactNode;
}

/** Give the CSS variables that put some bars in their place on the map. */
function barsStyle({ from, to }: BarRange, shown: BarRange) {
  const length = shown.to - shown.from;
  return cssVariables({
    "--ss-x": `${((from - shown.from) / length) * 100}%`,
    "--ss-w": `${((to - from) / length) * 100}%`,
  });
}

/**
 * Decide which bars the map shows. They change only as far as necessary to contain the
 * visible bars.
 *
 * @returns The bars, and a function that sets the first one.
 */
function useShownBars(song: Song, range: BarRange): [BarRange, (from: number) => void] {
  const [first, setFirst] = useState(0);
  const last = clampRange({ from: first, to: first + MAX_VISIBLE_BARS }, song.bars);
  const { from, to } = revealRange(last, range, song.bars);
  // The next move starts from here. React permits this for the state of the same component.
  if (from !== first) setFirst(from);
  return [useMemo(() => ({ from, to }), [from, to]), setFirst];
}

/** Properties of `MapButton`. */
interface MapButtonProps {
  direction: -1 | 1;
  disabled: boolean;
  onClick: () => void;
}

/** Show the button at one end of the strip. */
function MapButton({ direction, disabled, onClick }: MapButtonProps): JSX.Element {
  const label = direction < 0 ? "Earlier bars" : "Later bars";
  return (
    <button
      type="button"
      className="ss-button ss-song-map-button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      <svg className="ss-song-map-arrow" viewBox="0 0 8 12" aria-hidden="true">
        <path d={direction < 0 ? "M6.5 1 1.5 6l5 5" : "M1.5 1l5 5-5 5"} />
      </svg>
    </button>
  );
}

/** With more marks than this, the texts would touch. */
const MAX_MARKS = 16;

/** Properties of `MapRuler`. */
interface MapRulerProps extends Pick<Song, "beatsPerBar" | "tempo"> {
  shown: BarRange;
}

/** Show the numbers of the bars on the map, with the time at which each bar starts. */
const MapRuler = memo(function MapRuler({ shown, beatsPerBar, tempo }: MapRulerProps) {
  let step = 1;
  while ((shown.to - shown.from) / step > MAX_MARKS) step *= 2;
  const marks: number[] = [];
  // From a multiple of the step, so that a bar keeps its mark when the map moves.
  const first = Math.ceil(shown.from / step) * step;
  for (let bar = first; bar < shown.to; bar += step) marks.push(bar);

  return (
    <div className="ss-song-map-ruler" aria-hidden="true">
      {marks.map((bar) => (
        <span key={bar} className="ss-song-map-mark" style={barsStyle({ from: bar, to: bar + 1 }, shown)}>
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

/** Show the song, or a part of a long one, and let the user choose the visible bars on it. */
export function SongMap(props: SongMapProps): JSX.Element {
  const { song, range, onRange, renderPlayhead } = props;
  const stripRef = useRef<HTMLDivElement>(null);
  const [shown, setFirst] = useShownBars(song, range);
  const { selected, handlePointerDown } = useMapDrag(stripRef, { shown, range, onRange });
  const isAll = range.to - range.from >= shown.to - shown.from;
  const markerClasses = ["ss-song-map-marker"];
  if (selected) markerClasses.push("is-dragging");
  if (!isAll) markerClasses.push("is-movable");

  /** Move the map by half of its length. The visible bars keep their place on it. */
  function scroll(direction: -1 | 1): void {
    const step = (direction * MAX_VISIBLE_BARS) / 2;
    const next = clampRange({ from: shown.from + step, to: shown.to + step }, song.bars);
    const shift = next.from - shown.from;
    setFirst(next.from);
    onRange({ from: range.from + shift, to: range.to + shift });
  }

  return (
    <div className="ss-song-map">
      <MapButton direction={-1} disabled={shown.from <= 0} onClick={() => scroll(-1)} />
      <div
        ref={stripRef}
        className="ss-song-map-strip"
        data-testid="song-map"
        onPointerDown={handlePointerDown}
      >
        <MapPicture song={song} shown={shown} />
        <div className={markerClasses.join(" ")} style={barsStyle(selected ?? range, shown)} />
        {renderPlayhead?.(shown)}
      </div>
      <MapButton direction={1} disabled={shown.to >= song.bars} onClick={() => scroll(1)} />
      <MapRuler shown={shown} beatsPerBar={song.beatsPerBar} tempo={song.tempo} />
    </div>
  );
}
