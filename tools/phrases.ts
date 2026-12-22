// Short phrases for tools/fix-cycles.ts: every small word that can change the word after it (or that
// a rule may put in or take out), before nouns, verbs and adjectives of every initial letter, with
// each initial mutation. They cover combinations that no sentence we have happens to contain.
//
// The phrases are put together mechanically from the app's own word list and are NOT examples of
// Irish: most are ungrammatical, and nothing here says which are. They may only be used where that
// does not matter (whether corrections go round in a circle), never as correct or incorrect cases.
import { articleForm } from '../web/forms.ts';
import { eclipse, hPrefix, lenite, tPrefix, uneclipse, unHPrefix, unlenite, unTPrefix } from '../web/corrections.ts';
import type { GramadoirData } from '../src/types.ts';
import { IRREGULAR_FORMS } from '../src/irregular.ts';

/** Numbers: tagged as adjectives or nouns in the word list, so they are named here. */
const NUMBERS = ['aon', 'dhá', 'trí', 'ceithre', 'cúig', 'sé', 'seacht', 'ocht', 'naoi', 'deich', 'fiche', 'céad', 'chéad', 'dara', 'tríú'];
/** Word-list tags of the small words: question words, particles, conjunctions, the copula; and prepositions, possessives, articles. */
/** The simple prepositions as they stand before the article (CO17 ch. 8); the word list's others act like chun or ag. */
const BEFORE_ARTICLE = ['ag', 'ar', 'as', 'chuig', 'chun', 'faoi', 'gan', 'go dtí', 'idir', 'leis', 'roimh', 'thar', 'trasna', 'tríd', 'um'];
const BEFORE_VERB = ['Q', 'U', 'C', 'V cop="y"'];
const BEFORE_NOUN = ['S', 'D', 'T', ...BEFORE_VERB];
/** The word list has 7 groups by frequency: words come from the first (0) up to this one. */
const FREQUENT = 0;

/** The initials that mutate differently (s before a vowel or l n r lenites, before other letters not). */
function initial(w: string): string | null {
  const m = /^(s(?![aeiouáéíóúlnr])|[bcdfgmpstlnr]|[aeiouáéíóú])/.exec(w);
  return !m ? null : /[aeiouáéíóú]/.test(m[1]) ? 'vowel' : m[0] === 's' && !/^s[aeiouáéíóúlnr]/.test(w) ? 's+' : m[1];
}
const isPlain = (w: string) => /^[a-záéíóú]{3,9}$/.test(w)
  && ![unlenite, uneclipse, unHPrefix, unTPrefix].some((undo) => undo(w) !== null);
/** A word and its mutated forms. */
const mutations = (w: string) => [w, lenite(w), eclipse(w), hPrefix(w), tPrefix(w)].filter((x): x is string => x !== null);
const unique = (xs: string[]) => [...new Set(xs)];

/** `forms`: data/forms.json. The same data always gives the same phrases, in the same order. */
export function phrases(data: GramadoirData, forms: { n: string[]; a: string[] }): string[] {
  const rank = new Map<string, number>();
  const tags = new Map<string, string[]>();
  data.lexicon.forEach((tier, t) => {
    if (t > FREQUENT) return;
    for (const [w, codes] of Object.entries(tier)) {
      if (!rank.has(w)) rank.set(w, t);
      tags.set(w, [...(tags.get(w) ?? []), ...[...codes].map((c) => (data.pos as Record<string, string>)[c] ?? '')]);
    }
  });
  const words = [...tags.keys()].sort((a, b) => rank.get(a)! - rank.get(b)! || (a < b ? -1 : 1));
  const small = (tag: string) => words.filter((w) => tags.get(w)!.some((t) => t === `<${tag}>`));
  const particles = unique(BEFORE_NOUN.flatMap(small));
  const verbal = unique(BEFORE_VERB.flatMap(small));
  /** The most frequent entry for each kind (`kindOf`; null: leave it out). */
  const pick = <T>(entries: { w: string; entry: T }[], kindOf: (e: { w: string; entry: T }) => string | null): T[] => {
    const found = new Map<string, T>();
    for (const e of entries.filter((x) => rank.has(x.w) && isPlain(x.w)).sort((a, b) => rank.get(a.w)! - rank.get(b.w)! || (a.w < b.w ? -1 : 1))) {
      const kind = kindOf(e);
      if (kind !== null && !found.has(kind)) found.set(kind, e.entry);
    }
    return [...found.values()];
  };
  const one = (field: string) => field.split(',')[0];

  // One noun for each initial and gender, and one more whose genitive is spelt like its nominative
  // (saoire): nominative and genitive, singular and plural.
  const allNouns = forms.n.map((l) => l.split('|')).filter((f) => f.slice(0, 4).every(Boolean)).map((f) => ({ w: one(f[0]), entry: f }));
  const nouns = pick(
    allNouns,
    ({ w, entry }) => { const i = initial(w); return i && `${i} ${entry[4]} ${entry[0] === entry[1]}`; },
  );
  // The nouns before an adjective: what matters is not their initial but gender, a genitive like the
  // nominative or not, the last letter (d n t l s against a following d t s) and a plural in a
  // slender consonant (fir mhóra).
  const heads = pick(allNouns, ({ entry: [nsg, gsg, npl, , gender] }) =>
    `${gender} ${nsg === gsg} ${/[dntls]$/.test(nsg)} ${/[eií][^aeiouáéíóú]+$/.test(npl)}`);
  const adjectives = pick(
    forms.a.map((l) => l.split('|')).map((f) => ({ w: one(f[0]), entry: f })),
    // For each initial: one that changes its ending and one that does not, and one of each whose
    // lenited form is also a verb (phoiblí).
    ({ w, entry }) => {
      const i = initial(w);
      const verbToo = tags.get(lenite(w) ?? w)?.some((t) => t.startsWith('<V'));
      return i && `${i} ${entry.every((x) => x === entry[0])} ${verbToo}`;
    },
  );
  const TENSES = ['ord', 'láith', 'caite', 'fáist', 'gnáth', 'coinn', 'foshuit'];
  const verbs = unique([
    ...TENSES.flatMap((t) => pick(
      words.filter((w) => tags.get(w)!.some((x) => x.startsWith('<V') && x.includes(`t="${t}"`))).map((w) => ({ w, entry: w })),
      ({ w }) => initial(w),
    )),
    ...IRREGULAR_FORMS,
  ]);

  const out: string[] = [];
  const nounForms = nouns.map((f) => unique(f.slice(0, 4).map(one)));
  // small word (and article, number) + noun
  const beforeNoun = unique([...particles, ...NUMBERS, ...NUMBERS.map((n) => `an ${n}`), ...BEFORE_ARTICLE.flatMap((p) => [`${p} an`, `${p} na`])]);
  for (const p of beforeNoun) for (const n of nounForms) for (const w of n) for (const m of mutations(w)) out.push(`${p} ${m}`);
  // place names, months and other names, alone and after the words that ask for an article before them
  const names = [...tags.keys()].filter((w) => /^[A-ZÁÉÍÓÚ][a-záéíóú]+$/.test(w) && tags.get(w)!.some((t) => t.startsWith('<N')));
  for (const w of names) for (const p of ['', 'mí ', 'contae ', 'Contae ', 'muintir ', 'i ', 'in ', 'go ', 'ó ', 'an ', 'na ', 'sa ']) out.push(`${p}${w}`);
  // small word + verb + subject
  for (const p of verbal) for (const v of verbs) for (const m of mutations(v)) out.push(`${p} ${m} sé`);
  // noun + adjective, the noun as it stands after the article (or without it)
  const ROLES = ['nsg', 'gsg', 'npl', 'gpl'] as const;
  // (unlenited only: the fixes lenite an adjective or undo it, so a loop always comes back to the plain form)
  const adjectiveForms = unique(adjectives.flatMap((f) => f.map(one)).filter(Boolean));
  for (const f of heads) {
    ROLES.forEach((role, i) => {
      const article = role === 'nsg' || role === 'gsg' && f[4] === 'm' ? 'an' : 'na';
      for (const head of [one(f[i]), `${article} ${articleForm(one(f[i]), role, f[4])}`]) for (const a of adjectiveForms) out.push(`${head} ${a}`);
    });
  }
  // noun + genitive singular noun + adjective: the adjective may belong to either
  const first = ['m', 'f'].flatMap((g) => { const f = heads.find((n) => n[4] === g)!; return unique([one(f[0]), one(f[2])]); });
  for (const h of first) for (const f of heads) for (const a of adjectiveForms) out.push(`${h} ${one(f[1])} ${a}`);
  return unique(out);
}
