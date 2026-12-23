// Playback buttons and the settings of the song.

import { useId, useSyncExternalStore } from "react";
import type { JSX } from "react";
import type { Player } from "../player/player.ts";
import type { SongCommand } from "../song/commands.ts";
import { SONG_LIMITS } from "../song/model.ts";
import type { BeatsPerBar, Song } from "../song/model.ts";
import { CommitField } from "../ui/CommitField.tsx";

const BEATS_CHOICES: readonly BeatsPerBar[] = [2, 3, 4];

/** Properties of `Transport`. */
export interface TransportProps {
  song: Song;
  player: Player;
  /** Whether the visible bars repeat. The parent owns this. */
  loop: boolean;
  onLoop: (loop: boolean) => void;
  /** Tick at which playback starts. */
  startTick: number;
  onCommand: (command: SongCommand) => void;
  /** Show tempo, bars and beats. Default true. */
  showSettings?: boolean;
}

/** Let the user play the song and change its settings. */
export function Transport(props: TransportProps): JSX.Element {
  const { song, player, loop, onLoop, startTick, onCommand, showSettings = true } = props;
  // The player can stop by itself at the end of the song, so its state is not kept here.
  const isPlaying = useSyncExternalStore(player.subscribe, player.isPlaying);

  return (
    <div className="ss-transport">
      <button
        type="button"
        className={isPlaying ? "ss-button ss-transport-play is-playing" : "ss-button ss-transport-play"}
        onClick={() => (isPlaying ? player.stop() : player.play(startTick))}
      >
        {isPlaying ? "Stop" : "Play"}
      </button>
      <button
        type="button"
        className="ss-button ss-transport-loop"
        aria-pressed={loop}
        onClick={() => onLoop(!loop)}
      >
        Loop visible bars
      </button>
      {showSettings && <SongSettings song={song} onCommand={onCommand} />}
    </div>
  );
}

/** Show the fields for the tempo, the bars and the beats in a bar. */
function SongSettings({ song, onCommand }: Pick<TransportProps, "song" | "onCommand">): JSX.Element {
  return (
    <div className="ss-transport-settings">
      <NumberField
        label="Tempo"
        value={song.tempo}
        limits={SONG_LIMITS.tempo}
        onChange={(tempo) => onCommand({ type: "setTempo", tempo })}
      />
      <NumberField
        label="Bars"
        value={song.bars}
        limits={SONG_LIMITS.bars}
        wholeOnly
        onChange={(bars) => onCommand({ type: "setBars", bars })}
      />
      <BeatsSelect song={song} onCommand={onCommand} />
    </div>
  );
}

/** Properties of `NumberField`. */
interface NumberFieldProps {
  label: string;
  value: number;
  /** Both ends are permitted. */
  limits: { min: number; max: number };
  /** Refuse fractions. Default false. */
  wholeOnly?: boolean;
  onChange: (value: number) => void;
}

/** Show a field for one number. It reports only a new number that is permitted. */
function NumberField(props: NumberFieldProps): JSX.Element {
  const { label, value, limits, wholeOnly = false, onChange } = props;

  /** Report the typed number. To do nothing makes the field show the old value again. */
  function commit(text: string): void {
    // An empty text would become 0, which is not a number that the user typed.
    if (text.trim() === "") return;
    const next = Number(text);
    const isPermitted =
      next >= limits.min && next <= limits.max && (!wholeOnly || Number.isInteger(next));
    // "110.0" is a different text from "110", but the same number.
    if (isPermitted && next !== value) onChange(next);
  }

  return (
    <CommitField
      label={label}
      type="number"
      min={limits.min}
      max={limits.max}
      value={String(value)}
      onCommit={commit}
    />
  );
}

/** Show the choice of beats in a bar. Sections have a length in bars, so they lock it. */
function BeatsSelect({ song, onCommand }: Pick<TransportProps, "song" | "onCommand">): JSX.Element {
  const id = useId();
  const isLocked = song.sections.length > 0;

  return (
    <div className="ss-select ss-transport-beats">
      <label className="ss-select-label" htmlFor={id}>
        Beats in a bar
      </label>
      <select
        id={id}
        className="ss-select-input"
        value={song.beatsPerBar}
        disabled={isLocked}
        title={isLocked ? "Remove all sections to change this" : undefined}
        onChange={(event) => {
          const chosen = Number(event.currentTarget.value);
          const beatsPerBar = BEATS_CHOICES.find((beats) => beats === chosen);
          if (beatsPerBar) onCommand({ type: "setBeatsPerBar", beatsPerBar });
        }}
      >
        {BEATS_CHOICES.map((beats) => (
          <option key={beats} value={beats}>
            {beats}
          </option>
        ))}
      </select>
    </div>
  );
}
