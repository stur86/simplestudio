// The bar numbers above the tracks. A click sets where the playback starts, and a drag
// marks the bars that repeat.

import { useEffect, useRef, useState } from "react";
import type { JSX, PointerEvent as ReactPointerEvent, ReactNode, RefObject } from "react";
import { TICKS_PER_BEAT } from "../song/model.ts";
import type { Song } from "../song/model.ts";
import { barTicks, songTicks } from "../song/query.ts";
import { clampRange, fractionToTick, snapTick, tickToFraction } from "./geometry.ts";
import type { BarRange } from "./geometry.ts";
import { cssVariables, isInRange } from "./trackView.ts";
import { useLatest } from "./useLatest.ts";

/** With more bars than this, the numbers would touch. */
const MAX_NUMBERS = 16;

/** A pointer that moves less than this makes a click, because a hand is never still. */
const DRAG_PIXELS = 4;

/** Much less than one pixel. It corrects rounding errors at the exact start of a beat. */
const TICK_TOLERANCE = 1e-6;

/** Properties of `TimeRuler`. */
export interface TimeRulerProps {
  song: Song;
  /** The visible bars. */
  range: BarRange;
  /** Where the playback starts, in ticks. */
  startTick: number;
  loop: BarRange | null;
  onStart: (tick: number) => void;
  onLoop: (loop: BarRange) => void;
  playhead?: ReactNode;
}

/** Show the bars, the start marker and the loop, and let the user set both. */
export function TimeRuler(props: TimeRulerProps): JSX.Element {
  const { song, range, startTick, loop, playhead } = props;
  const rulerRef = useRef<HTMLDivElement>(null);
  const { draggedLoop, handlePointerDown } = useRulerPointer(props, rulerRef);

  return (
    <div
      ref={rulerRef}
      className="ss-time-ruler"
      data-testid="time-ruler"
      onPointerDown={handlePointerDown}
    >
      <LoopMarker loop={draggedLoop ?? loop} range={range} isDragging={draggedLoop !== null} />
      <BarNumbers range={range} />
      {isInRange(startTick, 1, range, song) && (
        <div
          className="ss-time-ruler-start"
          data-testid="start-marker"
          style={cssVariables({ "--ss-x": percent(tickToFraction(startTick, range, barTicks(song))) })}
        />
      )}
      {playhead}
    </div>
  );
}

/** Show the bar numbers. In a wide range only each second or fourth bar has one. */
function BarNumbers({ range }: { range: BarRange }): JSX.Element {
  const { from, to } = range;
  const step = numberStep(to - from);
  // Multiples of the step, so that the numbers do not jump when the range moves.
  const first = Math.ceil(from / step) * step;
  const bars = Array.from({ length: Math.ceil((to - first) / step) }, (_, i) => first + i * step);

  return (
    <div className="ss-time-ruler-numbers" aria-hidden>
      {bars.map((bar) => (
        <span
          key={bar}
          className="ss-time-ruler-number"
          style={cssVariables({ "--ss-x": percent(barFraction(bar, range)) })}
        >
          {bar + 1}
        </span>
      ))}
    </div>
  );
}

/** Properties of `LoopMarker`. */
interface LoopMarkerProps {
  loop: BarRange | null;
  /** The visible bars. */
  range: BarRange;
  isDragging: boolean;
}

/** Show the visible part of the loop, if there is one. */
function LoopMarker({ loop, range, isDragging }: LoopMarkerProps): JSX.Element | null {
  if (!loop) return null;
  const from = Math.max(loop.from, range.from);
  const to = Math.min(loop.to, range.to);
  if (from >= to) return null;

  const left = barFraction(from, range);
  const width = barFraction(to, range) - left;
  return (
    <div
      className={isDragging ? "ss-time-ruler-loop is-dragging" : "ss-time-ruler-loop"}
      data-testid="loop-marker"
      style={cssVariables({ "--ss-x": percent(left), "--ss-w": percent(width) })}
    />
  );
}

/** A primary button that is down on the ruler. */
interface RulerPress {
  pointerId: number;
  /** Place of the press in the window, in pixels. */
  clientX: number;
  clientY: number;
  /** The beat at the press, in ticks. */
  tick: number;
  /** The bars marked now; null until the pointer moves far enough for a drag. */
  loop: BarRange | null;
}

/** Make clicks and drags of the ruler into calls of `onStart` and `onLoop`. */
function useRulerPointer(props: TimeRulerProps, rulerRef: RefObject<HTMLElement | null>) {
  const latest = useLatest(props);
  // The ref is for the listeners, because two events can come before the next render.
  // The state is for the screen.
  const pressRef = useRef<RulerPress | null>(null);
  const [draggedLoop, setDraggedLoop] = useState<BarRange | null>(null);

  /** Keep the press for the listeners and show its loop. */
  function updatePress(next: RulerPress | null): void {
    pressRef.current = next;
    setDraggedLoop(next?.loop ?? null);
  }

  /** Give the press of this pointer, with the bars up to where the pointer is now. */
  function movedPress(event: PointerEvent): RulerPress | null {
    const press = pressRef.current;
    if (!press || !rulerRef.current || press.pointerId !== event.pointerId) return null;
    const distance = Math.hypot(event.clientX - press.clientX, event.clientY - press.clientY);
    // A drag stays a drag when the pointer comes back to its start.
    if (!press.loop && distance < DRAG_PIXELS) return press;

    const { song, range } = latest.current;
    const tick = beatAt(rulerRef.current, event.clientX, song, range);
    return { ...press, loop: barsBetween(press.tick, tick, song) };
  }

  /** Start a press, if no other pointer is active. */
  function handlePointerDown(event: ReactPointerEvent): void {
    if (event.button !== 0 || !rulerRef.current) return;
    if (pressRef.current && pressRef.current.pointerId !== event.pointerId) return;
    const { pointerId, clientX, clientY } = event;
    const tick = beatAt(rulerRef.current, clientX, props.song, props.range);
    updatePress({ pointerId, clientX, clientY, tick, loop: null });
  }

  /** Continue a drag, or start it when the pointer is far enough from the press. */
  function handleMove(event: PointerEvent): void {
    const press = movedPress(event);
    if (press?.loop) updatePress(press);
  }

  /** Report the click or the drag. */
  function handleUp(event: PointerEvent): void {
    const press = movedPress(event);
    if (!press) return;
    updatePress(null);
    const { onLoop, onStart } = latest.current;
    if (press.loop) onLoop(press.loop);
    else onStart(press.tick);
  }

  /** Forget the press when the browser takes the pointer away. */
  function handleCancel(event: PointerEvent): void {
    if (pressRef.current?.pointerId === event.pointerId) updatePress(null);
  }

  /** Forget the press with Escape. */
  function handleKeyDown(event: KeyboardEvent): void {
    if (event.key === "Escape" && pressRef.current) updatePress(null);
  }

  useEffect(() => {
    // On `window`, because the pointer can leave the ruler during a drag.
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleCancel);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleCancel);
      window.removeEventListener("keydown", handleKeyDown);
    };
    // The handlers use only refs and a state setter, so the first ones stay correct.
  }, []);

  return { draggedLoop, handlePointerDown };
}

/** Give the start of the beat at a horizontal place in the window, inside the song. */
function beatAt(ruler: Element, clientX: number, song: Song, range: BarRange): number {
  const { left, width } = ruler.getBoundingClientRect();
  // A ruler without a layout has no width to divide by.
  const fraction = width > 0 ? (clientX - left) / width : 0;
  const tick = fractionToTick(fraction, range, barTicks(song));
  const beat = snapTick(tick + TICK_TOLERANCE, TICKS_PER_BEAT, "floor");
  return Math.min(songTicks(song) - TICKS_PER_BEAT, Math.max(0, beat));
}

/** Give all bars from one tick to another, both included. The order is not important. */
function barsBetween(tickA: number, tickB: number, song: Song): BarRange {
  const from = Math.floor(Math.min(tickA, tickB) / barTicks(song));
  const to = Math.floor(Math.max(tickA, tickB) / barTicks(song)) + 1;
  // The song can become shorter during the drag.
  return clampRange({ from, to }, song.bars);
}

/** Give the position of the start of a bar in a range: 0 is its left edge, 1 its right. */
function barFraction(bar: number, range: BarRange): number {
  return tickToFraction(bar, range, 1);
}

/** Write a fraction as a CSS percentage. */
function percent(fraction: number): string {
  return `${fraction * 100}%`;
}

/** Give the distance between two numbers in bars: 1, 2, 4 ... */
function numberStep(bars: number): number {
  let step = 1;
  while (bars / step > MAX_NUMBERS) step *= 2;
  return step;
}
