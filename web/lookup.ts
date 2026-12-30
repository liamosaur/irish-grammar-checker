// A dictionary link for a word the checker doesn't know: teanglann.ie, Foclóir Gaeilge–Béarla. Its page
// also names the word an inflected or mutated form may belong to (bhfear: fear) and lists similar
// words. A plain link: nothing is sent unless the reader follows it.

/** Flags on a word that isn't in the word list: near-miss (MOLADH) or not (GRAM, ANAITHNID). */
const UNKNOWN_WORD = new Set(['MOLADH', 'GRAM', 'ANAITHNID']);

/** The dictionary page for the flagged word, or null for any other kind of flag. */
export function lookupUrl(rule: string, word: string): string | null {
  if (!UNKNOWN_WORD.has(rule) || !word) return null;
  // As the site's own search box writes addresses: _ for a space or a full stop.
  const path = word.normalize('NFC').replace(/[\u2018\u2019]/g, "'").replace(/[ .]/g, '_');
  return `https://www.teanglann.ie/en/fgb/${encodeURIComponent(path)}`;
}
