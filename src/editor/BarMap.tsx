// The Song Map tab: the whole song on one page, in rows of 8 bars. The user selects bars here, to
// change the order of the song.

import { memo, useEffect, useId, useMemo, useRef, useState } from "react";
import type { JSX, KeyboardEvent, MouseEvent, PointerEvent, RefObject } from "react";
import type { Player } from "../player/player.ts";
import type { Session } from "../session/session.ts";
import { useSession } from "../session/useSession.ts";
import type { Song } from "../song/model.ts";
import { barTicks } from "../song/query.ts";
import { Menu } from "../ui/Menu.tsx";
import type { MenuItem } from "../ui/Menu.tsx";
import { SECTION_COLORS } from "./colors.ts";
import type { BarRange } from "./geometry.ts";
import { barTimeText } from "./labels.ts";
import { MapPicture } from "./MapPicture.tsx";
import { Playhead } from "./Playhead.tsx";
import { cssVariables } from "./trackView.ts";

/** Bars in one row. */
const ROW_BARS = 8;

/** Properties of `BarMap`. */
export interface BarMapProps {
  session: Session;
  /** Plays the song of the session. */
  player: Player;
  /** The items for a right click on a bar, for the present state. */
  barMenu: readonly MenuItem[];
}

/** The two ends of a selection. A change with Shift moves the active one. */
interface Ends {
  anchor: number;
  active: number;
}

/** Give the bars from one end to the other, both included. */
function barsBetween({ anchor, active }: Ends): BarRange {
  return { from: Math.min(anchor, active), to: Math.max(anchor, active) + 1 };
}

/** Show the song in rows, and let the user select bars. */
export function BarMap({ session, player, barMenu }: BarMapProps): JSX.Element {
  const { song, state } = useSession(session);
  const { selectedBars, loop, follow } = state;
  const listRef = useRef<HTMLDivElement>(null);
  const [lastEnds, setLastEnds] = useState<Ends>({ anchor: 0, active: 0 });
  const [menuPosition, setMenuPosition] = useState<{ x: number; y: number } | null>(null);
  const listId = useId();
  const rows = useRows(song.bars);

  // Another part of the program can select bars too, for example after a move.
  const last = barsBetween(lastEnds);
  const isLast = selectedBars?.from === last.from && selectedBars.to === last.to;
  const ends: Ends | null =
    selectedBars && (isLast ? lastEnds : { anchor: selectedBars.from, active: selectedBars.to - 1 });
  useBarInView(listRef, ends?.active ?? null, song);
  useRowOfPlayback(listRef, player, song, follow);

  /** Select the bars between two ends. */
  function select(next: Ends): void {
    setLastEnds(next);
    session.selectBars(barsBetween(next));
  }

  /** Select one bar, or all from the first selected one to this one. */
  function handlePointerDown(event: PointerEvent, bar: number): void {
    if (event.button !== 0) return;
    select({ anchor: event.shiftKey && ends ? ends.anchor : bar, active: bar });
  }

  /** Make the selection longer while the main button is down. */
  function handlePointerEnter(event: PointerEvent, bar: number): void {
    if (event.pointerType !== "touch" && event.buttons === 1 && ends) select({ ...ends, active: bar });
  }

  /** Open the menu for the selected bars. A bar outside them becomes the selection first. */
  function handleContextMenu(event: MouseEvent, bar: number): void {
    event.preventDefault();
    if (!selectedBars || bar < selectedBars.from || bar >= selectedBars.to) select({ anchor: bar, active: bar });
    setMenuPosition({ x: event.clientX, y: event.clientY });
  }

  /** Move the selection with the arrows, or make it longer with Shift. */
  function handleKeyDown(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "Escape" && selectedBars) {
      event.preventDefault();
      session.selectBars(null);
      return;
    }
    const step = stepOfKey(event.key, song.bars);
    if (step === null) return;
    // This also keeps the shortcuts of the menus from the key.
    event.preventDefault();
    // Without a selection, the keys go on from the last place.
    const wanted = ends ? ends.active + step : lastEnds.active;
    const active = Math.max(0, Math.min(song.bars - 1, wanted));
    select({ anchor: event.shiftKey && ends ? ends.anchor : active, active });
  }

  return (
    <div className="ss-bar-map">
      <div
        ref={listRef}
        className="ss-bar-map-rows"
        role="listbox"
        aria-label="Bars"
        aria-multiselectable
        aria-activedescendant={ends ? `${listId}-${ends.active}` : undefined}
        tabIndex={0}
        style={cssVariables({ "--ss-tracks": song.tracks.length })}
        onKeyDown={handleKeyDown}
      >
        {rows.map((row) => (
          <div
            key={row.from}
            className="ss-bar-map-row"
            role="presentation"
            style={cssVariables({ "--ss-w": `${((row.to - row.from) / ROW_BARS) * 100}%` })}
          >
            <div className="ss-bar-map-picture">
              <MapPicture song={song} shown={row} />
              <SectionNames song={song} row={row} />
              <Playhead player={player} range={row} song={song} />
            </div>
            {Array.from({ length: row.to - row.from }, (_, index) => {
              const bar = row.from + index;
              const isSelected = selectedBars !== null && bar >= selectedBars.from && bar < selectedBars.to;
              const isLoop = loop !== null && bar >= loop.from && bar < loop.to;
              return (
                <div
                  key={bar}
                  id={`${listId}-${bar}`}
                  className={isLoop ? "ss-bar-map-bar is-loop" : "ss-bar-map-bar"}
                  role="option"
                  aria-label={`Bar ${bar + 1}`}
                  aria-selected={isSelected}
                  onPointerDown={(event) => handlePointerDown(event, bar)}
                  onPointerEnter={(event) => handlePointerEnter(event, bar)}
                  onContextMenu={(event) => handleContextMenu(event, bar)}
                >
                  <span className="ss-bar-map-number">
                    {bar + 1} <span className="ss-song-map-time">{barTimeText(bar, song)}</span>
                  </span>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      {menuPosition && (
        <Menu label="Bars" items={barMenu} position={menuPosition} onClose={() => setMenuPosition(null)} />
      )}
    </div>
  );
}

/** Give the bars of each row. The same objects stay until the length of the song changes. */
function useRows(bars: number): BarRange[] {
  return useMemo(
    () =>
      Array.from({ length: Math.ceil(bars / ROW_BARS) }, (_, index) => ({
        from: index * ROW_BARS,
        to: Math.min(bars, (index + 1) * ROW_BARS),
      })),
    [bars],
  );
}

/** Tell how many bars a key moves the selection; null for another key. */
function stepOfKey(key: string, bars: number): number | null {
  switch (key) {
    case "ArrowLeft":
      return -1;
    case "ArrowRight":
      return 1;
    case "ArrowUp":
      return -ROW_BARS;
    case "ArrowDown":
      return ROW_BARS;
    case "Home":
      return -bars;
    case "End":
      return bars;
    default:
      return null;
  }
}

/** Scroll the page so that a bar is visible, when it or the song changes. */
function useBarInView(listRef: RefObject<HTMLElement | null>, bar: number | null, song: Song): void {
  useEffect(() => {
    if (bar === null) return;
    listRef.current?.querySelectorAll('[role="option"]')[bar]?.scrollIntoView({ block: "nearest" });
  }, [listRef, bar, song]);
}

/** Scroll to the row that is heard, each time that the playback goes to another row. */
function useRowOfPlayback(listRef: RefObject<HTMLElement | null>, player: Player, song: Song, isOn: boolean): void {
  const ticks = barTicks(song) * ROW_BARS;
  useEffect(() => {
    if (!isOn) return;
    let frame: number | null = null;
    let lastRow: number | null = null;

    /** Look at the position on each frame of the screen, while the player plays. */
    function follow(): void {
      const tick = player.position();
      const row = tick === null ? null : Math.floor(tick / ticks);
      if (row !== null && row !== lastRow) {
        listRef.current?.children[row]?.scrollIntoView({ block: "nearest" });
      }
      lastRow = row;
      frame = player.isPlaying() ? requestAnimationFrame(follow) : null;
    }
    /** Forget the planned frame. */
    function cancel(): void {
      if (frame !== null) cancelAnimationFrame(frame);
    }

    const unsubscribe = player.subscribe(() => {
      cancel();
      follow();
    });
    follow();
    return () => {
      unsubscribe();
      cancel();
    };
  }, [listRef, player, ticks, isOn]);
}

/** Show the name of each copy of a section, at its start in a row and on its first track. */
const SectionNames = memo(function SectionNames({ song, row }: { song: Song; row: BarRange }): JSX.Element {
  const length = row.to - row.from;
  return (
    <>
      {song.placements.map(({ id, sectionId, bar }) => {
        const section = song.sections.find((candidate) => candidate.id === sectionId);
        if (!section || bar >= row.to || bar + section.bars <= row.from) return null;
        const from = Math.max(bar, row.from);
        const to = Math.min(bar + section.bars, row.to);
        const lane = song.tracks.findIndex((track) => section.parts.some(({ trackId }) => trackId === track.id));
        return (
          <span
            key={id}
            className="ss-bar-map-section"
            style={cssVariables({
              "--ss-category": SECTION_COLORS[section.color] ?? "currentColor",
              "--ss-x": `${((from - row.from) / length) * 100}%`,
              "--ss-w": `${((to - from) / length) * 100}%`,
              "--ss-y": `${(lane / song.tracks.length) * 100}%`,
            })}
          >
            {section.name}
          </span>
        );
      })}
    </>
  );
});
