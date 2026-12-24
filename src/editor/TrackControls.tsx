// The instrument and the mix of one track, at the left of its notes.

import type {
  FocusEvent as ReactFocusEvent,
  JSX,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
} from "react";
import type { SongCommand } from "../song/commands.ts";
import type { InstrumentTarget } from "../session/actions.ts";
import type { MelodyTrack, Song, Track } from "../song/model.ts";
import { Slider } from "../ui/Slider.tsx";
import { trackColor } from "./colors.ts";
import { DrumControls } from "./DrumControls.tsx";
import { InstrumentSelect } from "./InstrumentSelect.tsx";
import { trackName } from "./labels.ts";
import { ScaleControls } from "./ScaleControls.tsx";
import { cssVariables } from "./trackView.ts";

/** Properties of `TrackControls`. */
export interface TrackControlsProps {
  song: Song;
  /** A track of the song. */
  track: Track;
  selected: boolean;
  onSelect: () => void;
  onCommand: (command: SongCommand) => void;
  /** Open an instrument of this track. */
  onEditInstrument: (instrumentId: string) => void;
  /** Make a new instrument for this track, or for one of its rows. */
  onNewInstrument: (target: InstrumentTarget) => void;
  /** Open the menu of the track, at a place in pixels of the window. */
  onMenu: (position: { x: number; y: number }) => void;
}

/** Let the user choose the sounds and the mix of one track. */
export function TrackControls(props: TrackControlsProps): JSX.Element {
  const { song, track, selected, onSelect, onMenu } = props;

  /**
   * Select the track for a press beside the buttons. The track then opens and the layout
   * moves, so with a press on a button the release would come at another place.
   */
  function handlePointerDown(event: ReactPointerEvent): void {
    const isControl = (event.target as Element).closest("button, input, select") !== null;
    if (!selected && !isControl) onSelect();
  }

  /** Select the track when the user goes to one of its controls with the keyboard. */
  function handleFocus(event: ReactFocusEvent): void {
    if (!selected && event.target.matches(":focus-visible")) onSelect();
  }

  /** Open the menu of the track in place of the menu of the browser. */
  function handleContextMenu(event: ReactMouseEvent): void {
    event.preventDefault();
    onSelect();
    onMenu({ x: event.clientX, y: event.clientY });
  }

  return (
    <div
      role="group"
      aria-label={`Track ${trackNumber(song, track)}: ${trackName(song, track)}`}
      className={selected ? "ss-track-controls is-selected" : "ss-track-controls"}
      style={cssVariables({ "--ss-category": trackColor(song, track) })}
      onPointerDown={handlePointerDown}
      onFocus={handleFocus}
      onContextMenu={handleContextMenu}
    >
      {track.rows ? (
        <span className="ss-track-controls-name">{trackName(song, track)}</span>
      ) : (
        <TrackInstrument {...props} track={track} />
      )}
      <MixControls {...props} />
      {selected &&
        (track.rows ? (
          <DrumControls {...props} track={track} />
        ) : (
          <ScaleControls track={track} onCommand={props.onCommand} />
        ))}
      {selected && <DeleteButton {...props} />}
    </div>
  );
}

/** Show the instruments of the song for a track that has one instrument. */
function TrackInstrument(props: TrackControlsProps & { track: MelodyTrack }): JSX.Element {
  const { song, track, onCommand, onEditInstrument, onNewInstrument } = props;
  const { id: trackId, instrumentId } = track;
  return (
    <InstrumentSelect
      song={song}
      className="ss-track-controls-instrument"
      label={`Instrument of track ${trackNumber(song, track)}`}
      value={instrumentId}
      onChoose={(chosen) =>
        onCommand({ type: "setTrackInstrument", trackId, instrumentId: chosen.id })
      }
      onEdit={() => onEditInstrument(instrumentId)}
      onNew={() => onNewInstrument({ kind: "track", trackId })}
    />
  );
}

/** Show the mute and solo toggles and the volume. */
function MixControls({ song, track, onCommand }: TrackControlsProps): JSX.Element {
  const { id: trackId, muted, solo, volume } = track;
  const number = trackNumber(song, track);

  return (
    <div className="ss-track-controls-mix">
      <ToggleButton
        label={`Mute track ${number}`}
        text="M"
        className="ss-track-controls-mute"
        pressed={muted}
        onClick={() => onCommand({ type: "setMix", trackId, muted: !muted })}
      />
      <ToggleButton
        label={`Solo track ${number}`}
        text="S"
        className="ss-track-controls-solo"
        pressed={solo}
        onClick={() => onCommand({ type: "setMix", trackId, solo: !solo })}
      />
      <Slider
        label={`Volume of track ${number}`}
        min={0}
        max={1}
        value={volume}
        format={percent}
        onChange={(next) => onCommand({ type: "setMix", trackId, volume: next })}
      />
    </div>
  );
}

/** Show a bin that deletes the track. An undo brings it back, so there is no question. */
function DeleteButton({ song, track, onCommand }: TrackControlsProps): JSX.Element {
  const label = `Delete track ${trackNumber(song, track)}`;
  return (
    <button
      type="button"
      className="ss-button ss-track-controls-delete"
      aria-label={label}
      title={label}
      onClick={() => onCommand({ type: "removeTrack", trackId: track.id })}
    >
      <svg className="ss-track-controls-bin" viewBox="0 0 16 16" aria-hidden="true">
        <path d="M2.5 4.5h11M6 4V2.5h4V4M4 4.5l.7 9h6.6l.7-9M6.7 7v4.5M9.3 7v4.5" />
      </svg>
    </button>
  );
}

/** Properties of `ToggleButton`. */
interface ToggleButtonProps {
  /** The full accessible name, also shown as the title. */
  label: string;
  /** The short text on the button. */
  text: string;
  className: string;
  pressed: boolean;
  onClick: () => void;
}

/** Show a button that is on or off and has space only for a letter. */
function ToggleButton({ label, text, className, pressed, onClick }: ToggleButtonProps): JSX.Element {
  return (
    <button
      type="button"
      className={`ss-button ${className}`}
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      onClick={onClick}
    >
      {text}
    </button>
  );
}

/** Give the number of a track on the screen, from 1. */
function trackNumber(song: Song, track: Track): number {
  return song.tracks.findIndex(({ id }) => id === track.id) + 1;
}

/** Write a volume of 0..1 as a percentage. */
function percent(volume: number): string {
  return `${Math.round(volume * 100)}%`;
}
