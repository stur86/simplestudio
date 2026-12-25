// The commands that change settings of the whole song.

import { checkInteger, checkNumber, checkText, findById, invalidData } from "./checks.ts";
import { fitChords } from "./chordCommands.ts";
import { SONG_LIMITS, SongError } from "./model.ts";
import type { BeatsPerBar, Song } from "./model.ts";
import { cutNote, mapShared } from "./noteLists.ts";
import { barTicks, songTicks } from "./query.ts";

/** Change the title. It can be empty. */
export function setTitle(song: Song, title: string): Song {
  checkText(title, "title");
  return { ...song, title };
}

/** Change the tempo. */
export function setTempo(song: Song, tempo: number): Song {
  checkNumber(tempo, SONG_LIMITS.tempo.min, SONG_LIMITS.tempo.max, "tempo");
  return { ...song, tempo };
}

/** Change the length of a bar. The number of bars stays. */
export function setBeatsPerBar(song: Song, beatsPerBar: BeatsPerBar): Song {
  if (![2, 3, 4].includes(beatsPerBar)) throw invalidData("A bar must have 2, 3 or 4 beats.");
  if (song.sections.length > 0) {
    throw new SongError("has-sections", "Remove the sections before you change the beats in a bar.");
  }
  const tracks = mapShared(song.tracks, (track) =>
    track.chords && beatsPerBar !== song.beatsPerBar
      ? { ...track, chords: fitChords(track.chords, barTicks(song), barTicks({ beatsPerBar })) }
      : track,
  );
  return fitFreeNotes({ ...song, beatsPerBar, tracks });
}

/** Change the length of the song. */
export function setBars(song: Song, bars: number): Song {
  checkInteger(bars, SONG_LIMITS.bars.min, SONG_LIMITS.bars.max, "number of bars");
  const isCut = song.placements.some(
    ({ bar, sectionId }) => bar + findById(song.sections, sectionId, "section").bars > bars,
  );
  if (isCut) throw new SongError("outside-song", "A section would be after the end of the song.");
  if (song.tracks.some(({ chords }) => chords?.some(({ bar }) => bar >= bars))) {
    throw new SongError("outside-song", "Some chords would be after the end of the song.");
  }
  return fitFreeNotes({ ...song, bars });
}

/** Cut the free notes at the end of the song; throw if one starts after it. */
function fitFreeNotes(song: Song): Song {
  const end = songTicks(song);
  const tracks = mapShared(song.tracks, (track) => {
    if (track.notes.some(({ start }) => start >= end)) {
      throw new SongError("outside-song", "Some notes would be after the end of the song.");
    }
    const notes = mapShared(track.notes, (note) => cutNote(note, end));
    return notes === track.notes ? track : { ...track, notes };
  });
  return { ...song, tracks };
}
