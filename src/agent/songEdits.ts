// Changes of the song settings and the instruments, for an agent.

import { changeControls, changePreset } from "../instruments/instrument.ts";
import type { Instrument } from "../instruments/model.ts";
import { createSong } from "../song/commands.ts";
import type { SongCommand } from "../song/commands.ts";
import type { Song } from "../song/model.ts";
import { newInstrument } from "../song/newInstruments.ts";
import type { Edit } from "./edit.ts";
import { findInstrument, shortId } from "./ids.ts";
import { ToolError } from "./toolError.ts";
import type { ToolArgs } from "./tools.ts";

/** Remove all parts of the song and set it up again. As commands, so undo brings all back. */
export function newSong(song: Song, args: ToolArgs<"new_song">): Edit {
  const empty = createSong();
  const settings = {
    title: empty.title,
    tempo: empty.tempo,
    beats_per_bar: empty.beatsPerBar,
    bars: empty.bars,
    ...args,
  };
  return {
    commands: [
      // This order is necessary: an instrument must have no track, and the beats can change
      // only without sections. A section goes away with its tracks.
      ...song.tracks.map(({ id }) => ({ type: "removeTrack", trackId: id }) as const),
      ...song.instruments.map(({ id }) => ({ type: "removeInstrument", instrumentId: id }) as const),
      ...settingCommands(settings),
    ],
    answer: () => ({}),
    text: "started a new song",
  };
}

/** Change the settings of the song. */
export function changeSong(_song: Song, args: ToolArgs<"change_song">): Edit {
  const commands = settingCommands(args);
  if (commands.length === 0) throw new ToolError("Give at least one setting to change.");
  return { commands, answer: () => ({}), text: "changed the song settings" };
}

/** Add an instrument. */
export function addInstrument(
  song: Song,
  args: ToolArgs<"add_instrument">,
  newId: () => string,
): Edit {
  const fresh = newInstrument(song, newId(), args.sound);
  const instrument = withValues(fresh, args);
  return {
    commands: [{ type: "addInstrument", instrument }],
    answer: () => ({ instrument: shortId(instrument.id), name: instrument.name }),
    text: `added the instrument ${instrument.name}`,
  };
}

/** Change the sound, name or controls of an instrument. */
export function changeInstrument(song: Song, args: ToolArgs<"change_instrument">): Edit {
  const old = findInstrument(song, args.instrument);
  const instrument = withValues(args.sound ? changePreset(old, args.sound) : old, args);
  return {
    commands: [{ type: "updateInstrument", instrument }],
    answer: () => ({ name: instrument.name, controls: instrument.controls }),
    text: `changed the instrument ${instrument.name}`,
  };
}

/** Remove an instrument. */
export function removeInstrument(song: Song, args: ToolArgs<"remove_instrument">): Edit {
  const { id, name } = findInstrument(song, args.instrument);
  return {
    commands: [{ type: "removeInstrument", instrumentId: id }],
    answer: () => ({}),
    text: `removed the instrument ${name}`,
  };
}

/** Give an instrument the name and the controls that are there. */
function withValues(
  instrument: Instrument,
  { name, controls }: Pick<ToolArgs<"add_instrument">, "name" | "controls">,
): Instrument {
  const named = name === undefined ? instrument : { ...instrument, name };
  return controls ? changeControls(named, controls) : named;
}

/** Make a command for each setting that is there. */
function settingCommands(args: ToolArgs<"change_song">): SongCommand[] {
  const { title, tempo, beats_per_bar: beatsPerBar, bars } = args;
  const commands: SongCommand[] = [];
  if (title !== undefined) commands.push({ type: "setTitle", title });
  if (tempo !== undefined) commands.push({ type: "setTempo", tempo });
  if (beatsPerBar !== undefined) commands.push({ type: "setBeatsPerBar", beatsPerBar });
  if (bars !== undefined) commands.push({ type: "setBars", bars });
  return commands;
}
