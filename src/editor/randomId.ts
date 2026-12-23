// Ids for new parts of a song.

const ID_BYTES = 16;

/**
 * Make a random id. `crypto.randomUUID` would be shorter, but it does not exist on a
 * page without https, for example on a phone in the local network.
 */
export function randomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(ID_BYTES));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
