// The song and the sounds as an agent reads them: short ids, note names, and bars and beats
// that count from 1.

import { trackName } from "../editor/labels.ts";
import { groupPresets } from "../instruments/search.ts";
import { NOTE_NAMES, noteName } from "../music/notes.ts";
import type { SessionState } from "../session/session.ts";
import type { Song, Track } from "../song/model.ts";
import { chordsOfTrack, flattenSong, instrumentOf, songTicks } from "../song/query.ts";
import type { FlatNote } from "../song/query.ts";
import { TICKS_PER_BEAT } from "../song/model.ts";
import { findTrack, noteRefId, shortId } from "./ids.ts";
import { notesInBars } from "./noteEdits.ts";
import { beatsOf, placeAt } from "./positions.ts";
import type { ToolArgs } from "./tools.ts";

/** The number of notes in one answer. More would fill the memory of an agent. */
const MAX_NOTES = 1000;

/** Describe all of a song except its notes, and what the user sees. */
export function describeSong(song: Song, state: SessionState): object {
  const seconds = (songTicks(song) / TICKS_PER_BEAT) * (60 / song.tempo);
  return {
    title: song.title,
    // Its name for save_song and open_song.
    saved_as: state.savedName,
    tempo: song.tempo,
    beats_per_bar: song.beatsPerBar,
    bars: song.bars,
    seconds: Number(seconds.toFixed(1)),
    instruments: song.instruments.map(({ id, name, presetId, controls }) => ({
      id: shortId(id),
      name,
      sound: presetId,
      controls,
    })),
    tracks: song.tracks.map((track) => describeTrack(song, track)),
    sections: song.sections.map(({ id, name, bars, parts }) => ({
      id: shortId(id),
      name,
      bars,
      tracks: parts.map(({ trackId }) => shortId(trackId)),
      copies: song.placements
        .filter(({ sectionId }) => sectionId === id)
        .map((copy) => ({ id: shortId(copy.id), bar: copy.bar + 1 })),
    })),
    view: describeView(song, state),
  };
}

/** Describe the notes of a track in some bars. */
export function describeNotes(song: Song, args: ToolArgs<"get_notes">): object {
  const track = findTrack(song, args.track);
  const notes = notesInBars(song, track, args);
  const shown = notes.slice(0, MAX_NOTES).map((note) => describeNote(song, track, note));
  if (shown.length === notes.length) return { notes: shown };
  const hint = `${notes.length - shown.length} later notes are not here. Ask for fewer bars.`;
  return { notes: shown, hint };
}

/** List the sounds that agree with a search. */
export function describeSounds({ category, search }: ToolArgs<"list_sounds">): object {
  const groups = groupPresets(search).filter((group) => !category || group.category.id === category);
  return {
    sounds: groups.flatMap((group) =>
      group.presets.map(({ id, name, keywords }) => ({
        id,
        name,
        category: group.category.id,
        keywords: keywords.join(", "),
      })),
    ),
  };
}

/** Describe a track without its notes. */
function describeTrack(song: Song, track: Track): object {
  const { id, volume, muted, solo } = track;
  const noteCount = flattenSong(song).filter(({ trackId }) => trackId === id).length;
  const common = { id: shortId(id), name: trackName(song, track), volume, muted, solo };
  if (track.rows) {
    const rows = track.rows.map((row, index) => {
      const { id: instrument, name } = instrumentOf(song, row);
      return { row: index + 1, name, instrument: shortId(instrument), pitch: noteName(row.pitch) };
    });
    return { ...common, notes: noteCount, drum_rows: rows };
  }
  if (track.chords) {
    return {
      ...common,
      notes: noteCount,
      instrument: shortId(track.instrumentId),
      chords: chordsOfTrack(song, id).map(({ bar, pitch, type, rhythm }) => ({
        bar: bar + 1,
        root: noteName(pitch),
        type,
        rhythm: rhythm.map(({ start, length, velocity }) => ({
          beat: 1 + beatsOf(start),
          length: beatsOf(length),
          velocity,
        })),
      })),
      mode: track.mode,
    };
  }
  const { scale, overlays = [] } = track;
  return {
    ...common,
    notes: noteCount,
    instrument: shortId(track.instrumentId),
    scale: scale ? { root: NOTE_NAMES[scale.root], type: scale.type } : null,
    ...(overlays.length > 0 && { overlays: overlays.map(shortId) }),
  };
}

/** Describe one note where it sounds. */
function describeNote(song: Song, track: Track, note: FlatNote): object {
  const { pitch, start, length, velocity, sectionId } = note;
  const section = song.sections.find(({ id }) => id === sectionId);
  return {
    // The notes of a chord track cannot change, so they have no id for the agent.
    ...(!track.chords && { id: noteRefId(note) }),
    ...placeAt(song, start),
    length: beatsOf(length),
    ...(track.rows ? { row: pitch + 1 } : { pitch: noteName(pitch) }),
    velocity,
    ...(section && { section: section.name }),
  };
}

/** Describe what the user sees and has selected. */
function describeView(song: Song, state: SessionState): object {
  const { tab, trackId, notes, placementId, range, loop, selectedBars, startTick, isPlaying } = state;
  return {
    tab,
    selected_track: trackId && shortId(trackId),
    selected_notes: notes.map(noteRefId),
    selected_copy: placementId && shortId(placementId),
    visible_bars: [range.from + 1, range.to],
    loop_bars: loop && [loop.from + 1, loop.to],
    // The user selects these on the Song Map tab.
    selected_bars: selectedBars && [selectedBars.from + 1, selectedBars.to],
    playback_start: placeAt(song, startTick),
    is_playing: isPlaying,
  };
}
