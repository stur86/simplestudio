// The tools of an agent that make sound files or measure the sound. They do not change the song.

import { trackName } from "../editor/labels.ts";
import type { BarRange } from "../editor/geometry.ts";
import { measureWav } from "../player/wav.ts";
import { TICKS_PER_BEAT } from "../song/model.ts";
import type { Song } from "../song/model.ts";
import { barTicks } from "../song/query.ts";
import type { AudioFiles, RenderAudio } from "../studio/ExportDialog.tsx";
import { findTrack, shortId } from "./ids.ts";
import { barRange } from "./positions.ts";
import { ToolError } from "./toolError.ts";
import type { ToolArgs } from "./tools.ts";

/** Make the sound files of the song, or of some tracks and bars. */
export async function exportAudio(
  song: Song,
  args: ToolArgs<"export_audio">,
  renderAudio: RenderAudio,
): Promise<{ title: string; files: AudioFiles }> {
  const range = barRange(song, args);
  const ids = args.tracks && findIds(song, args.tracks);
  const files = await renderAudio(ids ? onlyTracks(song, ids) : song, range, args.ending ?? "fade", () => {});
  if (!files) throw new ToolError("Nothing can be heard in these bars.");
  // The files of single tracks need different names.
  const only = ids?.length === 1 && song.tracks.find(({ id }) => id === ids[0]);
  return { title: only ? `${song.title || "song"} - ${trackName(song, only)}` : song.title, files };
}

/** Measure the sum of the tracks, and each track alone. */
export async function measureAudio(
  song: Song,
  args: ToolArgs<"measure_audio">,
  renderAudio: RenderAudio,
): Promise<object> {
  const range = barRange(song, args);
  const groups = groupsOfBars(range, args.every_bars);
  const ids = args.tracks && findIds(song, args.tracks);

  /** Make the sound of a song and measure all of it, and each group of bars. */
  async function measure(heard: Song): Promise<{ peak: number; mean_level_db: number | null; groups?: object[] }> {
    const files = await renderAudio(heard, range, "fade", () => {});
    const wav = files && new Uint8Array(await files.main.arrayBuffer());
    const levels = (from?: number, to?: number) => {
      const { peak, meanDb } = wav ? measureWav(wav, from, to) : { peak: 0, meanDb: null };
      return { peak, mean_level_db: meanDb };
    };
    const secondsPerBar = (barTicks(song) / TICKS_PER_BEAT) * (60 / song.tempo);
    const inGroups = groups.map(({ from, to }) => ({
      from_bar: from + 1,
      to_bar: to,
      ...levels((from - range.from) * secondsPerBar, (to - range.from) * secondsPerBar),
    }));
    return { ...levels(), ...(groups.length > 0 && { groups: inGroups }) };
  }

  const mix = await measure(ids ? onlyTracks(song, ids) : song);
  const tracks: object[] = [];
  // One after the other, because each one already uses several threads.
  for (const track of song.tracks.filter(({ id }) => !ids || ids.includes(id))) {
    const { id, muted } = track;
    const levels = await measure(onlyTracks(song, [id]));
    tracks.push({ id: shortId(id), name: trackName(song, track), ...(muted && { muted }), ...levels });
  }
  return { mix, tracks };
}

/** Find the full ids of tracks. */
function findIds(song: Song, ids: readonly string[]): string[] {
  return ids.map((id) => findTrack(song, id).id);
}

/** Give a song in which only these tracks can be heard. The open song does not change. */
function onlyTracks(song: Song, ids: readonly string[]): Song {
  const tracks = song.tracks.map((track) =>
    ids.includes(track.id) ? { ...track, muted: false, solo: true } : { ...track, solo: false },
  );
  return { ...song, tracks };
}

/** Divide bars into groups of `size`. The last one can be shorter. No groups without a size. */
function groupsOfBars({ from, to }: BarRange, size: number | undefined): BarRange[] {
  if (size === undefined) return [];
  const count = Math.ceil((to - from) / size);
  return Array.from({ length: count }, (_, index) => {
    const start = from + index * size;
    return { from: start, to: Math.min(to, start + size) };
  });
}
