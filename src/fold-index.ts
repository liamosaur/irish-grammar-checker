// Finds the words of a word list that differ from a given one only in case and fadas, for the
// spelling suggestions. Built when the first unknown word needs it, over about 500,000 words, so it
// holds no strings of its own: a Map keyed by the folded words took five times as long and six times
// the memory. All text is Latin-1 (src/engine.ts).

/** Per character code: lower case, without its fada. */
const FOLD = new Uint8Array(256);
for (let c = 0; c < 256; c++) {
  const l = String.fromCharCode(c).toLowerCase();
  const fada = 'áéíóú'.indexOf(l);
  FOLD[c] = (fada >= 0 ? 'aeiou'[fada] : l).charCodeAt(0);
}

/** `word` in lower case without fadas. */
export function foldFada(word: string): string {
  let out = '', last = 0;
  for (let i = 0; i < word.length; i++) {
    const c = word.charCodeAt(i), f = FOLD[c];
    if (f !== c) { out += word.slice(last, i) + String.fromCharCode(f); last = i + 1; }
  }
  return last ? out + word.slice(last) : word;
}

export class FoldIndex {
  /** The words that have a capital or a fada; any other is its own folded form, found in the word list itself. */
  private words: string[] = [];
  /** Hash of the folded word -> the last such word's number + 1 in `words`, and from each word to the one before it (0: none). */
  private head: Int32Array;
  private next: Int32Array;

  /** `seen` gets a 1 for the code of every character in the words. */
  constructor(words: Iterable<string>, count: number, seen: Uint8Array) {
    let size = 1024;
    while (size < count) size *= 2;
    this.head = new Int32Array(size);
    const next = new Int32Array(count + 1);
    for (const w of words) {
      let h = 0, folded = false;
      for (let i = 0; i < w.length; i++) {
        const c = w.charCodeAt(i), f = FOLD[c];
        seen[c] = 1;
        if (f !== c) folded = true;
        h = (Math.imul(h, 31) + f) | 0;
      }
      if (!folded) continue;
      const slot = (h ^ (h >>> 15)) & (size - 1);
      const n = this.words.push(w);
      next[n] = this.head[slot];
      this.head[slot] = n;
    }
    this.next = next.slice(0, this.words.length + 1);
  }

  /** The words with a capital or a fada that are `word` but for case and fadas. */
  like(word: string): string[] {
    let h = 0;
    for (let i = 0; i < word.length; i++) h = (Math.imul(h, 31) + FOLD[word.charCodeAt(i)]) | 0;
    let out = NONE;
    for (let n = this.head[(h ^ (h >>> 15)) & (this.head.length - 1)]; n; n = this.next[n]) {
      const w = this.words[n - 1];
      if (!same(w, word)) continue; // another word with the same hash
      if (out === NONE) out = [];
      out.push(w);
    }
    return out;
  }
}

const NONE: string[] = [];

function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (FOLD[a.charCodeAt(i)] !== FOLD[b.charCodeAt(i)]) return false;
  return true;
}
