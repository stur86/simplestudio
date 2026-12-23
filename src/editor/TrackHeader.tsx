// The name, mix and order of one track.

import type { JSX } from "react";
import type { SongCommand } from "../song/commands.ts";
import type { Instrument } from "../instruments/model.ts";
import type { Track } from "../song/model.ts";
import { Slider } from "../ui/Slider.tsx";
import { instrumentColor } from "./colors.ts";
import { cssVariables } from "./trackView.ts";

/** Properties of `TrackHeader`. */
export interface TrackHeaderProps {
  track: Track;
  /** The instrument of the track. */
  instrument: Instrument;
  /** Position of the track in the song, from 0. */
  index: number;
  /** Number of tracks in the song. */
  count: number;
  selected: boolean;
  /** The track cannot be deleted. Default false. */
  locked?: boolean;
  onSelect: () => void;
  onCommand: (command: SongCommand) => void;
  /** Default true. */
  showMix?: boolean;
  /** Show the buttons that move and delete the track. Default true. */
  showOrder?: boolean;
}

/** Show one track by name, with its controls. */
export function TrackHeader(props: TrackHeaderProps): JSX.Element {
  const { instrument, selected, locked = false, onSelect, showMix = true, showOrder = true } = props;

  return (
    <div
      className={selected ? "ss-track-header is-selected" : "ss-track-header"}
      style={cssVariables({ "--ss-category": instrumentColor(instrument) })}
    >
      <button
        type="button"
        className="ss-button ss-track-header-name"
        aria-pressed={selected}
        onClick={onSelect}
      >
        {instrument.name}
      </button>
      {locked && <span className="ss-track-header-locked">Locked</span>}
      {showMix && <MixControls {...props} />}
      {showOrder && <OrderControls {...props} />}
    </div>
  );
}

/** Show the mute and solo toggles and the volume. */
function MixControls({ track, instrument, onCommand }: TrackHeaderProps): JSX.Element {
  const { id: trackId, muted, solo, volume } = track;
  const { name } = instrument;

  return (
    <div className="ss-track-header-mix">
      <CompactButton
        label={`Mute ${name}`}
        symbol="M"
        className="ss-track-header-mute"
        pressed={muted}
        onClick={() => onCommand({ type: "setMix", trackId, muted: !muted })}
      />
      <CompactButton
        label={`Solo ${name}`}
        symbol="S"
        className="ss-track-header-solo"
        pressed={solo}
        onClick={() => onCommand({ type: "setMix", trackId, solo: !solo })}
      />
      <Slider
        label={`Volume ${name}`}
        min={0}
        max={1}
        value={volume}
        format={percent}
        onChange={(next) => onCommand({ type: "setMix", trackId, volume: next })}
      />
    </div>
  );
}

/** Show the buttons that move the track and, if it is not locked, delete it. */
function OrderControls(props: TrackHeaderProps): JSX.Element {
  const { track, instrument, index, count, locked = false, onCommand } = props;
  const trackId = track.id;
  const { name } = instrument;

  return (
    <div className="ss-track-header-order">
      <CompactButton
        label={`Move ${name} up`}
        symbol="↑"
        className="ss-track-header-move"
        disabled={index <= 0}
        onClick={() => onCommand({ type: "moveTrack", trackId, toIndex: index - 1 })}
      />
      <CompactButton
        label={`Move ${name} down`}
        symbol="↓"
        className="ss-track-header-move"
        disabled={index >= count - 1}
        onClick={() => onCommand({ type: "moveTrack", trackId, toIndex: index + 1 })}
      />
      {!locked && (
        <CompactButton
          label={`Delete ${name}`}
          symbol="×"
          className="ss-track-header-delete"
          onClick={() => onCommand({ type: "removeTrack", trackId })}
        />
      )}
    </div>
  );
}

/** Properties of `CompactButton`. */
interface CompactButtonProps {
  /** The full accessible name, also shown as the title. */
  label: string;
  /** The short text on the button. */
  symbol: string;
  className: string;
  /** Only for a toggle button. */
  pressed?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

/** Show a button that has space only for a symbol. */
function CompactButton(props: CompactButtonProps): JSX.Element {
  const { label, symbol, className, pressed, disabled, onClick } = props;
  return (
    <button
      type="button"
      className={`ss-button ${className}`}
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      {symbol}
    </button>
  );
}

/** Write a volume of 0..1 as a percentage. */
function percent(volume: number): string {
  return `${Math.round(volume * 100)}%`;
}
