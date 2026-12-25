// Changes of the song that add instruments and tracks, or change a base sound. Each is
// one undo step, and selects what it added.

import { getPreset } from "../instruments/catalogue.ts";
import { changePreset } from "../instruments/instrument.ts";
import type { Instrument } from "../instruments/model.ts";
import type { InstrumentTarget } from "../session/actions.ts";
import type { Session } from "../session/session.ts";
import type { SongCommand } from "../song/commands.ts";
import { uniqueName } from "../song/instrumentNames.ts";
import { chordTrackCommands, FIRST_DRUMS, newInstrument, rowsWithSounds } from "../song/newInstruments.ts";

/** Add a track that uses an instrument of the song. */
export function addTrackWith(session: Session, instrumentId: string): void {
  const trackId = session.newId();
  if (session.send({ type: "addTrack", trackId, instrumentId })) session.openTrack(trackId);
}

/**
 * Add a drum track. It uses the instruments of the song that have the sound of a drum,
 * and makes the missing ones.
 */
export function addDrumTrack(session: Session): void {
  const { rows, commands } = rowsWithSounds(session.getSong(), FIRST_DRUMS, session.newId);
  const trackId = session.newId();
  commands.push({ type: "addDrumTrack", trackId, rows });
  if (session.send(commands)) session.openTrack(trackId);
}

/** Add a chord track. It uses the instrument of a note track, or else a new one. */
export function addChordTrack(session: Session): void {
  const trackId = session.newId();
  const { commands } = chordTrackCommands(session.getSong(), trackId, session.newId);
  if (session.send(commands)) session.openTrack(trackId);
}

/** Add an instrument with a preset, and give it to its target. */
export function addNewInstrument(
  session: Session,
  target: InstrumentTarget,
  presetId: string,
): void {
  const instrument = newInstrument(session.getSong(), session.newId(), presetId);
  const commands: SongCommand[] = [{ type: "addInstrument", instrument }];
  let newTrackId: string | null = null;
  if (target.kind === "track") {
    const { trackId } = target;
    commands.push({ type: "setTrackInstrument", trackId, instrumentId: instrument.id });
  } else if (target.kind === "drum-row") {
    const { trackId, row } = target;
    const drum = { instrumentId: instrument.id, pitch: getPreset(presetId).auditionPitch };
    if (row === null) commands.push({ type: "addDrumRow", trackId, row: drum });
    else commands.push({ type: "setDrumRow", trackId, row, ...drum });
  } else if (target.kind === "new-track") {
    newTrackId = session.newId();
    commands.push({ type: "addTrack", trackId: newTrackId, instrumentId: instrument.id });
  }

  if (!session.send(commands)) return;
  session.selectInstrument(instrument.id);
  if (newTrackId !== null) session.openTrack(newTrackId);
}

/** Add copies of instruments from another song. */
export function addImported(session: Session, chosen: readonly Instrument[]): void {
  const usedNames = instrumentNames(session);
  const instruments = chosen.map((instrument) => {
    const name = uniqueName(instrument.name, usedNames);
    // The next ones must also be different from this one.
    usedNames.push(name);
    return { ...instrument, id: session.newId(), name };
  });
  const [first] = instruments;
  if (!first) return;
  const isAdded = session.send(
    instruments.map((instrument) => ({ type: "addInstrument", instrument })),
  );
  if (isAdded) session.selectInstrument(first.id);
}

/** Give an instrument another base sound. */
export function changeSound(session: Session, instrument: Instrument, presetId: string): void {
  const changed = changePreset(instrument, presetId);
  // A name that stays is the choice of the user, also if another instrument has it.
  const name =
    changed.name === instrument.name
      ? changed.name
      : uniqueName(changed.name, instrumentNames(session, instrument.id));
  session.send({ type: "updateInstrument", instrument: { ...changed, name } });
}

/** List the names of the instruments, without the one with the id `exceptId`. */
function instrumentNames(session: Session, exceptId?: string): string[] {
  return session
    .getSong()
    .instruments.filter(({ id }) => id !== exceptId)
    .map(({ name }) => name);
}
