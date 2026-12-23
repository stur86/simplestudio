// Tests Transport: playback button with a real player, loop toggle, and the settings of the song.
import { afterEach, describe, expect, mock, test } from "bun:test";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Transport, type TransportProps } from "../../src/editor/Transport.tsx";
import { createFakeEngine } from "../../src/engine/fake.ts";
import { PRESETS } from "../../src/instruments/catalogue.ts";
import { createPlayer, type Player } from "../../src/player/player.ts";
import { applyCommand, createSong, type SongCommand } from "../../src/song/commands.ts";
import type { Song } from "../../src/song/model.ts";
import { trackWith } from "../song/build.ts";

/** Tempo 110, 16 bars, 4 beats in a bar. */
const SONG = createSong();
const SECTION_COMMANDS: SongCommand[] = [
  ...trackWith("lead", PRESETS[0]!.id),
  { type: "createSection", sectionId: "s", placementId: "p", trackIds: ["lead"], bar: 0, bars: 1 },
];
const SONG_WITH_SECTION = SECTION_COMMANDS.reduce(applyCommand, SONG);
const BEATS_TITLE = "Remove all sections to change this";

const openPlayers: Player[] = [];

afterEach(() => {
  cleanup();
  for (const player of openPlayers.splice(0)) player.dispose();
});

/** Make a real player on a silent engine, with a timer that runs only in `advance`. */
function makePlayer(song: Song) {
  const engine = createFakeEngine();
  let task: (() => void) | null = null;
  const player = createPlayer({
    engine,
    store: { getSong: () => song },
    every: (next) => {
      task = next;
      return () => {
        task = null;
      };
    },
  });
  openPlayers.push(player);
  function advance(seconds: number): void {
    engine.advance(seconds);
    task?.();
  }
  return { player, advance };
}

function setUp(changes: Partial<TransportProps> = {}) {
  const { player, advance } = makePlayer(changes.song ?? SONG);
  const onLoop = mock((_loop: boolean) => {});
  const onCommand = mock((_command: SongCommand) => {});
  const props = { song: SONG, player, loop: false, onLoop, startTick: 0, onCommand, ...changes };
  const view = render(<Transport {...props} />);
  const update = (next: Partial<TransportProps>) =>
    view.rerender(<Transport {...props} {...next} />);
  return { player, advance, onLoop, onCommand, update, unmount: view.unmount };
}

/** Check that exactly one of the names "Play" and "Stop" is shown, and give its button. */
function getPlayButton(name: "Play" | "Stop"): HTMLElement {
  const other = name === "Play" ? "Stop" : "Play";
  expect(screen.queryByRole("button", { name: other })).toBeNull();
  return screen.getByRole("button", { name });
}

function getField(label: string): HTMLInputElement {
  return screen.getByLabelText<HTMLInputElement>(label);
}

function getBeats(): HTMLSelectElement {
  return screen.getByLabelText<HTMLSelectElement>("Beats in a bar");
}

function typeText(label: string, text: string): void {
  fireEvent.change(getField(label), { target: { value: text } });
}

describe("Transport playback", () => {
  test("Play starts at startTick, and the button becomes Stop", () => {
    const { player } = setUp({ startTick: 96 });
    fireEvent.click(getPlayButton("Play"));
    expect(player.isPlaying()).toBe(true);
    expect(player.position()).toBe(96);
    getPlayButton("Stop");
  });

  test("Play uses the newest startTick", () => {
    const { player, update } = setUp({ startTick: 96 });
    update({ startTick: 192 });
    fireEvent.click(getPlayButton("Play"));
    expect(player.position()).toBe(192);
  });

  test("Stop stops the player, and the button becomes Play", () => {
    const { player } = setUp();
    fireEvent.click(getPlayButton("Play"));
    fireEvent.click(getPlayButton("Stop"));
    expect(player.isPlaying()).toBe(false);
    getPlayButton("Play");
  });

  test("the button becomes Play when the song ends by itself", () => {
    const { player, advance } = setUp();
    fireEvent.click(getPlayButton("Play"));
    // 16 bars of 4 beats at tempo 110 are less than 35 seconds.
    act(() => advance(36));
    expect(player.isPlaying()).toBe(false);
    getPlayButton("Play");
  });

  test("the button follows a player that other code starts and stops", () => {
    const { player } = setUp();
    act(() => player.play());
    getPlayButton("Stop");
    act(() => player.stop());
    getPlayButton("Play");
  });

  test("shows Stop at first if the player plays already", () => {
    const { player } = makePlayer(SONG);
    player.play();
    setUp({ player });
    getPlayButton("Stop");
  });
});

describe("Transport loop", () => {
  test.each([true, false])("shows loop = %p, and a click reports the opposite", (loop) => {
    const { onLoop } = setUp({ loop });
    const button = screen.getByRole("button", { name: "Loop visible bars" });
    expect(button.getAttribute("aria-pressed")).toBe(String(loop));
    fireEvent.click(button);
    expect(onLoop.mock.calls).toEqual([[!loop]]);
    // The parent owns the value, so the button does not change without it.
    expect(button.getAttribute("aria-pressed")).toBe(String(loop));
  });
});

describe("Transport settings", () => {
  test("shows the values of the song by default", () => {
    setUp({ song: createSong({ tempo: 95, bars: 12, beatsPerBar: 3 }) });
    expect(getField("Tempo").type).toBe("number");
    expect(getField("Tempo").value).toBe("95");
    expect(getField("Bars").type).toBe("number");
    expect(getField("Bars").value).toBe("12");
    expect(getBeats().value).toBe("3");
  });

  test("showSettings = false hides the settings, but not the playback buttons", () => {
    setUp({ showSettings: false });
    for (const label of ["Tempo", "Bars", "Beats in a bar"]) {
      expect(screen.queryByLabelText(label)).toBeNull();
    }
    getPlayButton("Play");
    screen.getByRole("button", { name: "Loop visible bars" });
  });

  describe.each([
    ["Enter", (input: HTMLElement) => fireEvent.keyDown(input, { key: "Enter" })],
    ["blur", (input: HTMLElement) => fireEvent.blur(input)],
  ])("on %s", (_name, finish) => {
    // The smallest and the largest permitted values.
    test.each<[string, string, SongCommand]>([
      ["Tempo", "40", { type: "setTempo", tempo: 40 }],
      ["Tempo", "240", { type: "setTempo", tempo: 240 }],
      ["Bars", "1", { type: "setBars", bars: 1 }],
      ["Bars", "64", { type: "setBars", bars: 64 }],
    ])("%s sends %p, and not before", (label, text, command) => {
      const { onCommand } = setUp();
      typeText(label, text);
      expect(onCommand).not.toHaveBeenCalled();
      finish(getField(label));
      expect(onCommand.mock.calls).toEqual([[command]]);
    });

    test.each([
      ["Tempo", "39", "110"],
      ["Tempo", "241", "110"],
      ["Tempo", "", "110"],
      ["Bars", "0", "16"],
      ["Bars", "65", "16"],
      ["Bars", "", "16"],
    ])("%s refuses %p and shows %p again", (label, text, old) => {
      const { onCommand } = setUp();
      typeText(label, text);
      finish(getField(label));
      expect(onCommand).not.toHaveBeenCalled();
      expect(getField(label).value).toBe(old);
    });

    test.each([
      ["Tempo", "120", "110"],
      ["Bars", "20", "16"],
    ])("%s sends nothing if the value is the same again", (label, other, old) => {
      const { onCommand } = setUp();
      typeText(label, other);
      typeText(label, old);
      finish(getField(label));
      expect(onCommand).not.toHaveBeenCalled();
    });
  });

  test("Beats in a bar offers 2, 3 and 4, and sends the selected number", () => {
    const { onCommand } = setUp();
    const select = getBeats();
    expect([...select.options].map(({ value }) => value)).toEqual(["2", "3", "4"]);
    expect(select.disabled).toBe(false);
    expect(screen.queryByTitle(BEATS_TITLE)).toBeNull();
    fireEvent.change(select, { target: { value: "3" } });
    expect(onCommand.mock.calls).toEqual([[{ type: "setBeatsPerBar", beatsPerBar: 3 }]]);
  });

  test("Beats in a bar is disabled, with a reason, while the song has sections", () => {
    setUp({ song: SONG_WITH_SECTION });
    expect(getBeats().disabled).toBe(true);
    // The title can be on the select or on an element around it.
    expect(getBeats().closest("[title]")?.getAttribute("title")).toBe(BEATS_TITLE);
  });
});
