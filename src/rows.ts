// Finding a word in the rows of data/forms.json ("nsg|gsg|npl|gpl|gender", variants separated by ",").
// Few words of a text are ever looked up, so the rows are searched when one is, rather than indexed at
// load: an index of all of them took a large part of the loading time and of the memory.

/** Per table: its rows as one text, a line each, as written and in lower case. */
const texts = new WeakMap<string[], { rows: string; lower: string }>();

/** The rows with `word` (in lower case) as one of their forms, whatever its case there, in table order. */
export function rowsWith(table: string[], word: string): string[] {
  if (!word) return [];
  let t = texts.get(table);
  if (!t) {
    const rows = `\n${table.join('\n')}\n`;
    texts.set(table, (t = { rows, lower: rows.toLowerCase() })); // the same length: a position in one is the same place in the other
  }
  const out: string[] = [];
  for (let p = t.lower.indexOf(word); p >= 0; p = t.lower.indexOf(word, p + 1)) {
    if (!'\n|,'.includes(t.lower[p - 1]) || !'\n|,'.includes(t.lower[p + word.length])) continue; // part of a longer word
    const end = t.rows.indexOf('\n', p);
    out.push(t.rows.slice(t.rows.lastIndexOf('\n', p) + 1, end));
    p = end - 1; // on to the next row
  }
  return out;
}
