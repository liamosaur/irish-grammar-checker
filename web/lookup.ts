import { quotedParts } from './corrections.ts';

// Dictionary links on spelling notes: teanglann.ie, Foclóir Gaeilge–Béarla, where a learner can read
// more about the word. Its page also names the word an inflected or mutated form may belong to
// (bhfear: fear) and lists similar words. Plain links: nothing is sent unless the reader follows one.

/** Notes on a word that isn't in the word list: near-miss (MOLADH) or not (GRAM, ANAITHNID). */
const UNKNOWN_WORD = new Set(['MOLADH', 'GRAM', 'ANAITHNID']);
/** Spelling notes that name the correct word, or the correct root of a longer one. */
const NAMES_CORRECT = new Set(['MICHEART', 'MIMHOIRF', 'CAIGHDEAN', 'CAIGHMOIRF', 'DROCHMHOIRF']);
/** Some place names and titles have up to eleven standard forms. */
const MAX_LINKS = 3;

/**
 * The words to link to the dictionary from a note: the correct word(s) where it names them (achmainn:
 * acmhainn), the suggestions for an unknown word (or the word itself when there are none), none for
 * any other note.
 */
export function lookupWords(v: { rule: string; words: string; arg?: string; suggestions: string[] }): string[] {
  let found: string[] = [];
  if (UNKNOWN_WORD.has(v.rule)) found = v.suggestions.length ? v.suggestions : [v.words];
  else if (NAMES_CORRECT.has(v.rule)) found = quotedParts(v.arg ?? '').filter((p) => p.option)
    .flatMap((p) => p.text.split(/,\s*/)); // usa (fhusa, fusa): alternatives in the brackets too
  // -ú is an ending, not a word
  return [...new Set(found)].filter((w) => w && !w.startsWith('-')).slice(0, MAX_LINKS);
}

/** The word's dictionary page, addressed as the site's own search box does: _ for a space or a full stop. */
export function dictionaryUrl(word: string): string {
  const path = word.normalize('NFC').replace(/[\u2018\u2019]/g, "'").replace(/[ .]/g, '_');
  return `https://www.teanglann.ie/en/fgb/${encodeURIComponent(path)}`;
}
