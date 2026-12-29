// The search with words, which all lists with a search field use.

/** Split a query into lower-case words. A blank query gives no words. */
export function splitWords(query: string): string[] {
  return query.toLowerCase().split(/\s+/).filter((word) => word !== "");
}

/** Tell if every word is a part of one of the fields. The words must be in lower case. */
export function matchesWords(fields: readonly string[], words: readonly string[]): boolean {
  // The fields stay separate, so that a word cannot match across two of them.
  const lower = fields.map((field) => field.toLowerCase());
  return words.every((word) => lower.some((field) => field.includes(word)));
}
