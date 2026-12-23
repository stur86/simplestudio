// Names for new instruments.

/** The name for an instrument when the wanted name is empty. */
const DEFAULT_NAME = "Instrument";

/**
 * Find a name that is not in use, so that the user can tell instruments apart.
 *
 * @param wanted - Spaces at its ends are removed. An empty text counts as "Instrument".
 * @param used - The names in use. Capitals count.
 * @returns `wanted`, or the first free one of "wanted 2", "wanted 3" and so on.
 */
export function uniqueName(wanted: string, used: readonly string[]): string {
  const base = wanted.trim() || DEFAULT_NAME;
  const usedNames = new Set(used);
  let name = base;
  for (let number = 2; usedNames.has(name); number++) name = `${base} ${number}`;
  return name;
}
