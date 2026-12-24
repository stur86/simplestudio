// Changes of the song that add instruments and tracks, or change a base sound. Each is
// one undo step, and selects what it added.

import { getPreset } from "../instruments/catalogue.ts";
import { changePreset, createInstrument } from "../instruments/instrument.ts";
import type { Instrument } from "../instruments/model.ts";
import type { InstrumentTarget } from "../session/actions.ts";
import type { Session } from "../session/session.ts";
import type { SongCommand } from "../song/commands.ts";
import { uniqueName } from "../song/instrumentNames.ts";

/** Add a track that uses an instrument of the song. */
export function addTrackWith(session: Session, instrumentId: string): void {
  const trackId = session.newId();
  if (session.send({ type: "addTrack", trackId, instrumentId })) session.selectTrack(trackId);
}

/** The drums of a new drum track, from the lowest row up. */
const FIRST_DRUMS = ["kick", "snare", "closed-hat", "open-hat"];

/**
 * Add a drum track. It uses the instruments of the song that have the sound of a drum,
 * and makes the missing ones.
 */
export function addDrumTrack(session: Session): void {
  const { instruments } = session.getSong();
  const commands: SongCommand[] = [];
  const rows = FIRST_DRUMS.map((presetId) => {
    const known = instruments.find((instrument) => instrument.presetId === presetId);
    const { auditionPitch: pitch } = getPreset(presetId);
    if (known) return { instrumentId: known.id, pitch };
    const preset = createInstrument(session.newId(), presetId);
    const instrument = { ...preset, name: uniqueName(preset.name, instrumentNames(session)) };
    commands.push({ type: "addInstrument", instrument });
    return { instrumentId: instrument.id, pitch };
  });
  const trackId = session.newId();
  commands.push({ type: "addDrumTrack", trackId, rows });
  if (session.send(commands)) session.selectTrack(trackId);
}

/** Add an instrument with a preset, and give it to its target. */
export function addNewInstrument(
  session: Session,
  target: InstrumentTarget,
  presetId: string,
): void {
  const preset = createInstrument(session.newId(), presetId);
  const instrument = { ...preset, name: uniqueName(preset.name, instrumentNames(session)) };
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
  if (newTrackId !== null) session.selectTrack(newTrackId);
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
