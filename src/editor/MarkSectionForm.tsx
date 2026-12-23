// The form that makes a new section from a range of bars.

import { useState } from "react";
import type { JSX } from "react";
import type { SongCommand } from "../song/commands.ts";
import type { Song, Track } from "../song/model.ts";
import { barTicks, placementAt } from "../song/query.ts";
import { BarField, parseBarNumber } from "./BarField.tsx";
import type { BarRange } from "./geometry.ts";
import { trackName } from "./labels.ts";

/** Properties of `MarkSectionForm`. */
export interface MarkSectionFormProps {
  song: Song;
  /** The first proposal for the bars. */
  range: BarRange;
  /** The first proposal for the tracks. */
  selectedTrackId: string | null;
  /** Tracks that the form does not offer. */
  lockedTrackIds: readonly string[];
  onCommand: (command: SongCommand) => void;
  onSelectPlacement: (placementId: string | null) => void;
  onClose: () => void;
  newId: () => string;
}

/** Let the user select bars and tracks, and make a section of them. */
export function MarkSectionForm(props: MarkSectionFormProps): JSX.Element {
  const { song, range, selectedTrackId, lockedTrackIds } = props;
  const { onCommand, onSelectPlacement, onClose, newId } = props;
  // The screen counts from 1 and shows the last bar, which `range` does not contain.
  const [fromText, setFromText] = useState(String(range.from + 1));
  const [toText, setToText] = useState(String(range.to));
  const [checkedIds, setCheckedIds] = useState<readonly string[]>(
    selectedTrackId === null ? [] : [selectedTrackId],
  );

  const offeredTracks = song.tracks.filter(({ id }) => !lockedTrackIds.includes(id));
  // A checked track can become locked, or go away, while the form is open.
  const trackIds = offeredTracks.map(({ id }) => id).filter((id) => checkedIds.includes(id));
  const bars: BarRange = { from: parseBarNumber(fromText) - 1, to: parseBarNumber(toText) };
  const reason = findMarkProblem(song, trackIds, bars);

  /** Add a track to the section, or take it out. */
  function toggleTrack(trackId: string): void {
    setCheckedIds((ids) =>
      ids.includes(trackId) ? ids.filter((id) => id !== trackId) : [...ids, trackId],
    );
  }

  /** Make the section and select its first placement. */
  function create(): void {
    const sectionId = newId();
    const placementId = newId();
    const { from, to } = bars;
    onCommand({
      type: "createSection",
      sectionId,
      placementId,
      trackIds,
      bar: from,
      bars: to - from,
    });
    onSelectPlacement(placementId);
    onClose();
  }

  return (
    <div className="ss-section-panel-form" role="group" aria-label="New section">
      <BarField label="From bar" text={fromText} bars={song.bars} onChange={setFromText} />
      <BarField label="To bar" text={toText} bars={song.bars} onChange={setToText} />
      <TrackChoice song={song} tracks={offeredTracks} checkedIds={trackIds} onToggle={toggleTrack} />
      {reason && <p className="ss-section-panel-reason">{reason}</p>}
      <div className="ss-section-panel-actions">
        <button type="button" className="ss-button" disabled={reason !== null} onClick={create}>
          Create section
        </button>
        <button type="button" className="ss-button" onClick={onClose}>
          Cancel
        </button>
      </div>
    </div>
  );
}

/** Properties of `TrackChoice`. */
interface TrackChoiceProps {
  song: Song;
  tracks: readonly Track[];
  checkedIds: readonly string[];
  onToggle: (trackId: string) => void;
}

/** Show a checkbox for each track. */
function TrackChoice({ song, tracks, checkedIds, onToggle }: TrackChoiceProps): JSX.Element {
  return (
    <fieldset className="ss-section-panel-tracks">
      <legend className="ss-section-panel-legend">Tracks</legend>
      {tracks.map((track) => (
        <label key={track.id} className="ss-section-panel-track">
          <input
            type="checkbox"
            className="ss-section-panel-checkbox"
            checked={checkedIds.includes(track.id)}
            onChange={() => onToggle(track.id)}
          />
          {trackName(song, track)}
        </label>
      ))}
    </fieldset>
  );
}

/** Tell why a section cannot be made; null if it can. */
function findMarkProblem(song: Song, trackIds: readonly string[], bars: BarRange): string | null {
  if (trackIds.length === 0) return "Choose at least one track";
  // Written so that NaN, from an incomplete number, is also a problem.
  const isInSong = bars.from >= 0 && bars.from < bars.to && bars.to <= song.bars;
  if (!isInSong) return "These bars are not in the song";
  return meetsSection(song, trackIds, bars) ? "There is already a section here" : null;
}

/** Tell if one of the tracks has a section in one of the bars. */
function meetsSection(song: Song, trackIds: readonly string[], bars: BarRange): boolean {
  // Sections start and end at bar lines, so one test for each bar is sufficient.
  for (let bar = bars.from; bar < bars.to; bar++) {
    const tick = bar * barTicks(song);
    if (trackIds.some((trackId) => placementAt(song, trackId, tick) !== null)) return true;
  }
  return false;
}
