// Checks of the values in commands, shared by all command files. Each one raises a
// SongError with a message that a user can read.

import { SongError } from "./model.ts";

/** Make the error for a value that is not permitted. */
export function invalidData(message: string): SongError {
  return new SongError("invalid-data", message);
}

/** Find an item by id, or throw "not-found". `kind` is the word for the message. */
export function findById<T extends { id: string }>(items: readonly T[], id: string, kind: string): T {
  const item = items.find((candidate) => candidate.id === id);
  if (!item) throw new SongError("not-found", `This ${kind} is not in the song.`);
  return item;
}

/** Make sure that a new id is a non-empty string that no item of its kind has. */
export function checkNewId(items: readonly { id: string }[], id: string, kind: string): void {
  checkFilledText(id, `id of the ${kind}`);
  if (items.some((item) => item.id === id)) {
    throw invalidData(`The song already has a ${kind} with the id "${id}".`);
  }
}

/** Make sure that a value is text. It can be empty. */
export function checkText(value: unknown, name: string): void {
  if (typeof value !== "string") throw invalidData(`The ${name} must be text.`);
}

/** Make sure that a value is text that is not empty. */
export function checkFilledText(value: unknown, name: string): void {
  checkText(value, name);
  if (value === "") throw invalidData(`The ${name} must not be empty.`);
}

/** Make sure that a value is true or false. */
export function checkFlag(value: unknown, name: string): void {
  if (typeof value !== "boolean") throw invalidData(`The ${name} must be true or false.`);
}

/** Make sure that a value is a number in a range. Both ends are permitted. */
export function checkNumber(value: unknown, min: number, max: number, name: string): void {
  // The comparison is written so that NaN fails it.
  if (typeof value !== "number" || !(value >= min && value <= max)) {
    throw invalidData(`The ${name} must be a number from ${min} to ${max}.`);
  }
}

/** Make sure that a value is a whole number in a range. Both ends are permitted. */
export function checkInteger(value: unknown, min: number, max: number, name: string): void {
  checkNumber(value, min, max, name);
  if (!Number.isInteger(value)) throw invalidData(`The ${name} must be a whole number.`);
}
