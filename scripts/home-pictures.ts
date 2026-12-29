// Makes the pictures of the studio for the homepage: `bun run pictures`. Run it after a change
// of how the studio looks. Each picture is there for light and for dark mode.

import { join } from "node:path";
import { chromium, type Browser, type Locator, type Page } from "playwright-core";
import studio from "../studio.html";
import { createBookExample } from "../src/book/exampleSong.ts";
import { formCommands, setPlaysIn } from "../src/book/sections.ts";
import { setReaderScale } from "../src/book/harmony.ts";
import { applyCommand, type SongCommand } from "../src/song/commands.ts";
import { encodeWav } from "../src/player/wav.ts";
import { serialiseSong } from "../src/song/file.ts";
import { TICKS_PER_BEAT, type Song } from "../src/song/model.ts";
import { barTicks } from "../src/song/query.ts";
import { sing } from "../test/melody/sounds.ts";
import { findChromium } from "./chromium.ts";

const FOLDER = join(import.meta.dir, "../src/app/pictures");
/** Where the studio keeps its song. */
const SONG_KEY = "simplestudio.song";
const SCHEMES = ["light", "dark"] as const;

let count = 0;
const newId = () => `p${count++}`;
const run = (song: Song, commands: readonly SongCommand[]) => commands.reduce(applyCommand, song);

/** The chord of each bar, and when it sounds: the start and length of each hit, in beats. */
const CHORDS = [
  { pitch: 57, type: "minor", hits: [[0, 1.5], [2, 1.5]] },
  { pitch: 53, type: "major", hits: [[0, 1.5], [2, 1.5]] },
  { pitch: 60, type: "major", hits: [[0, 1.5], [2, 1.5]] },
  { pitch: 55, type: "major", hits: [[0, 1.5], [2, 0.5], [3, 0.5]] },
] as const;

/** Make the commands that replace the notes of the chords by a chord track, and show it behind the melody. */
function useChordTrack(song: Song): SongCommand[] {
  const index = song.tracks.findIndex(({ id }) => id === "chords");
  const { instrumentId, volume } = song.tracks[index]!;
  return [
    { type: "removeTrack", trackId: "chords" },
    { type: "addChordTrack", trackId: "chords", instrumentId: instrumentId! },
    { type: "moveTrack", trackId: "chords", toIndex: index },
    { type: "setMix", trackId: "chords", volume },
    ...Array.from({ length: song.bars }, (_, bar): SongCommand => {
      const { pitch, type, hits } = CHORDS[bar % CHORDS.length]!;
      const rhythm = hits.map(([start, length]) => ({
        start: start * TICKS_PER_BEAT,
        length: length * TICKS_PER_BEAT,
        velocity: 0.8,
      }));
      return { type: "setChord", trackId: "chords", bar, chord: { pitch, type, rhythm } };
    }),
    { type: "setOverlays", trackId: "melody", overlayIds: ["chords"] },
  ];
}

/** The example song of the book in its scale, with a chord track. */
const example = run(createBookExample(), [
  { type: "setTitle", title: "Night walk" },
  ...setReaderScale(createBookExample(), { root: 9, type: "minor" }, newId),
]);
const loop = run(example, useChordTrack(example));

/** Make the commands that clear some tracks and the chords from bar 5 on. */
function clearSecondHalf(trackIds: readonly string[]): SongCommand[] {
  const half = 4 * barTicks(loop);
  const noteIds = loop.tracks
    .filter(({ id }) => trackIds.includes(id))
    .flatMap(({ notes }) => notes.filter(({ start }) => start >= half).map(({ id }) => id));
  return [
    { type: "removeNotes", noteIds },
    ...[4, 5, 6, 7].map((bar): SongCommand => ({ type: "setChord", trackId: "chords", bar, chord: null })),
  ];
}

/** The same song, with an accompaniment that is a section with two linked copies. */
function linkedSong(): Song {
  const trackIds = ["drums", "chords", "bass"];
  return run(loop, [
    ...clearSecondHalf(trackIds),
    { type: "createSection", sectionId: "a", placementId: "a-1", trackIds, bar: 0, bars: 4 },
    { type: "placeSection", sectionId: "a", placementId: "a-2", bar: 4 },
  ]);
}

/** A longer piece: the middle section has no drums. */
function pieceSong(): Song {
  const piece = run(loop, formCommands(loop, "AABA", newId));
  return run(piece, setPlaysIn(piece, piece.sections[1]!.id, "drums", false, newId));
}

/** Only the first half of the song, so that its notes are large. */
function halfSong(): Song {
  return run(loop, [
    ...clearSecondHalf(loop.tracks.map(({ id }) => id)),
    { type: "setBars", bars: 4 },
  ]);
}

/** One picture: the song, the window, and what the user does before it. */
interface Picture {
  name: string;
  song: Song;
  size: { width: number; height: number };
  prepare?: (page: Page) => Promise<unknown>;
  /** The part to show, from the top of `first` to the end of `last`; else the whole window. */
  part?: { first: (page: Page) => Locator; last?: (page: Page) => Locator };
}

/** The tracks of the example, from top to bottom. */
const ROWS = { drums: 0, chords: 1, bass: 2, melody: 3 } as const;
const row = (part: keyof typeof ROWS) => (page: Page) => page.locator(".ss-track-row").nth(ROWS[part]);
const openRow = (part: keyof typeof ROWS) => (page: Page) =>
  row(part)(page).getByRole("button", { name: /^Open track/ }).click();

/** Open a tool of the Tools menu. */
async function openTool(page: Page, name: string): Promise<void> {
  await page.getByRole("menuitem", { name: "Tools" }).click();
  await page.getByRole("menuitemcheckbox", { name }).click();
}
const toolWindow = (page: Page) => page.getByRole("dialog");

/** A made voice that sings a tune, a little out of tune: the pitch and the seconds of each note. */
const HUM = encodeWav(
  sing(
    ([[60, 0.5], [60, 0.5], [67, 0.5], [67, 0.5], [69, 0.5], [69, 0.5], [67, 1], [65, 0.5], [65, 0.5], [64, 0.5], [64, 0.5], [62, 0.5], [62, 0.5], [60, 1]] as const).map(
      ([pitch, seconds]) => [pitch + 0.25 * Math.sin(pitch), seconds] as const,
    ),
    0.15,
  ),
);

const PICTURES: readonly Picture[] = [
  { name: "studio", song: linkedSong(), size: { width: 1280, height: 760 }, prepare: openRow("melody") },
  {
    name: "notes",
    song: halfSong(),
    size: { width: 760, height: 660 },
    prepare: openRow("melody"),
    part: { first: row("melody") },
  },
  {
    name: "chords",
    song: halfSong(),
    size: { width: 760, height: 660 },
    prepare: openRow("chords"),
    part: { first: row("chords") },
  },
  {
    name: "humming",
    song: halfSong(),
    size: { width: 1010, height: 760 },
    prepare: async (page) => {
      await openTool(page, "Melody guesser");
      const file = { name: "hum.wav", mimeType: "audio/wav", buffer: Buffer.from(HUM) };
      await page.getByLabel("Audio file").setInputFiles(file);
      await toolWindow(page).getByRole("button", { name: "Guess tempo" }).click();
    },
    part: { first: toolWindow },
  },
  {
    name: "harmony",
    song: halfSong(),
    size: { width: 1010, height: 760 },
    prepare: async (page) => {
      await openTool(page, "Harmony navigator");
      const tool = toolWindow(page);
      const column = (name: string) => tool.getByRole("region", { name });
      await tool.getByRole("button", { name: "Dreamy" }).first().click();
      await column("Scales").getByRole("button", { name: "C lydian" }).click();
      await column("Chords").getByRole("button", { name: /maj7/ }).first().click();
    },
    part: { first: toolWindow },
  },
  { name: "drums", song: halfSong(), size: { width: 760, height: 660 }, part: { first: row("drums") } },
  {
    name: "sections",
    song: pieceSong(),
    size: { width: 760, height: 760 },
    prepare: async (page) => {
      await openRow("melody")(page);
      await page.getByRole("button", { name: "Full view" }).click();
    },
    part: { first: row("drums"), last: row("bass") },
  },
  {
    name: "instruments",
    song: loop,
    size: { width: 1010, height: 760 },
    prepare: async (page) => {
      await page.getByRole("tab", { name: "Instruments" }).click();
      await page.getByRole("button", { name: /^Flute/ }).click();
    },
    part: { first: (page) => page.locator(".ss-applet") },
  },
];

/** Find the place of the part of a picture. */
async function findPart(page: Page, { part }: Picture) {
  if (!part) return undefined;
  const first = (await part.first(page).boundingBox())!;
  const last = part.last ? (await part.last(page).boundingBox())! : first;
  return { ...first, height: last.y + last.height - first.y };
}

/** Change a PNG file into a smaller WebP file, with the browser. */
async function toWebp(page: Page, png: Buffer): Promise<Buffer> {
  const data = await page.evaluate(async (source) => {
    const image = new Image();
    image.src = source;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    canvas.getContext("2d")!.drawImage(image, 0, 0);
    return canvas.toDataURL("image/webp", 0.9);
  }, `data:image/png;base64,${png.toString("base64")}`);
  return Buffer.from(data.slice(data.indexOf(",") + 1), "base64");
}

/** Make one picture in one colour scheme. */
async function takePicture(browser: Browser, url: string, picture: Picture, scheme: (typeof SCHEMES)[number]) {
  const context = await browser.newContext({
    viewport: picture.size,
    colorScheme: scheme,
    deviceScaleFactor: 2,
  });
  await context.addInitScript(([key, song]) => localStorage.setItem(key!, song!), [
    SONG_KEY,
    serialiseSong(picture.song),
  ]);
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  await page.goto(url);
  await page.getByRole("menubar").waitFor();
  await picture.prepare?.(page);
  // The mark of the focus does not belong in a picture.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.waitForTimeout(300);
  const png = await page.screenshot({ clip: await findPart(page, picture) });
  const file = join(FOLDER, `${picture.name}-${scheme}.webp`);
  await Bun.write(file, await toWebp(page, png));
  await context.close();
  console.log(file);
}

const server = Bun.serve({ port: 0, development: false, routes: { "/": studio } });
const browser = await chromium.launch({ executablePath: findChromium() });
try {
  await Promise.all(
    PICTURES.flatMap((picture) =>
      SCHEMES.map((scheme) => takePicture(browser, server.url.href, picture, scheme)),
    ),
  );
} finally {
  await browser.close();
  await server.stop(true);
}
