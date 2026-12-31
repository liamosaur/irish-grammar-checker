// The two systems of the dative singular after the article (CO17 1.4, 1.7): An Córas
// Lárnach (ar an mbord, ar an suíochán, ar an eitleán dubh) and Córas an tSéimhithe
// (ar an bhord, ar an tsuíochán, ar an eitleán dhubh). Both are standard, but 1.7.1
// advises keeping to one ("Moltar cloí le córas amháin ... gan na córais a mheascadh").
// A sentence can't show a mix, so the engine marks each phrase that shows a system and,
// over the whole text (Gramadoir.settleDatives when it is checked in pieces), settles them
// into at most one note (settleMarks).
// Eclipsis after den/don/sa (1.4 N.B.) counts with An Córas Lárnach: the book allows it
// alongside that system.
import type { GrammarError } from './types.ts';

/** S: Córas an tSéimhithe; L: An Córas Lárnach (or the eclipsis of 1.4 N.B.). */
type System = 'S' | 'L';

/** The rule id of a phrase's mark before the count, and of the odd one out after it. */
const MARK = 'CORAS';
const KEPT: Record<System, string> = { S: 'CORASSEIMHIU', L: 'CORASLARNACH' };
/** The rule id of the one warning for a text that shows both systems more than once. */
const MIX = 'CORASMIX';

const ARTPREP = /^(ag|ar|as|chuig|fairis|ionsar|leis|roimh|thar|tríd|um)$/i;
const FUSED = /^(den|don|sa|san|faoin|ón)$/i;
/** Lenite in both systems (CO17 1.4.1, 1.7.3). */
const LENITING = /^(den|don|sa|san)$/i;

const PHRASE = /(?<=^| )<S>([^<]+)<\/S>( <T>[Aa]n<\/T>)? <N pl="n" gnt="n" gnd="([mf])">([^<]+)<\/N>(?: <A pl="n" gnt="n">([^<]+)<\/A>)?/g;

/** The system a noun after a preposition and the article shows, if any. */
function bySystemNoun(prep: string, masc: boolean, noun: string): System | null {
  const w = noun.toLowerCase();
  if (/^(mb|gc|nd|bhf|ng|bp|dt)/.test(w)) return 'L'; // ar an mbord; sa gCabhán (1.4 N.B.)
  if (masc && /^ts[aeiouáéíóúlnr]/.test(w)) return 'S'; // ar an tsuíochán (1.7.4)
  if (masc && /^s[aeiouáéíóúlnr]/.test(w)) return 'L'; // ar an suíochán (1.4.2)
  if (LENITING.test(prep)) return null; // den chrann, sa bhosca: both systems
  if (/^[bcfgmp]h/.test(w)) return 'S'; // ar an bhord (1.7.3)
  if (/^m[^bh]/.test(w)) return 'L'; // ar an máthair: m is not eclipsed (1.4.1)
  return null;
}

/**
 * Tagged as adjectives, but the same in both systems: the words of direction (an taobh thoir), the
 * demonstratives (den chineál seo) and the cardinal numbers.
 */
const INVARIABLE = /^(thoir|theas|thiar|thuaidh|seo|sin|siúd|dhá|trí|ceithre|cúig|sé|seacht|deich|céad)$/;

/** The system an adjective after a masculine noun shows, if any (1.4.3-4, 1.7.5-6). */
function bySystemAdjective(adj: string): System | null {
  const w = adj.toLowerCase();
  if (INVARIABLE.test(w)) return null;
  if (/^([bcdfgmpt]h|sh)/.test(w)) return 'S'; // ar an eitleán dhubh (lenited after n too)
  if (/^([bcdfgmpt]|s[aeiouáéíóúlnr])/.test(w)) return 'L'; // ar an eitleán dubh
  return null;
}

/** Wraps each phrase that shows a system in a mark (outside any error already marked). */
export function markDatives(s: string): string {
  return s.replace(PHRASE, (m, prep: string, art: string | undefined, gnd: string, noun: string, adj: string | undefined, at: number) => {
    if ((art ? !ARTPREP.test(prep) : !FUSED.test(prep))) return m;
    const before = s.slice(0, at);
    if ((before.match(/<E /g) ?? []).length > (before.match(/<\/E>/g) ?? []).length) return m;
    if (s.startsWith(' <E', at + m.length)) return m; // the next word has an error of its own
    const masc = gnd === 'm';
    const n = bySystemNoun(prep, masc, noun);
    const a = masc && adj ? bySystemAdjective(adj) : null;
    if (n && a && n !== a) return m; // a mix within one phrase: the rules report that
    const sys = n ?? a;
    if (!sys) return m;
    // Mark up to the word that shows the system.
    const end = n ? m.length - (adj ? ` <A pl="n" gnt="n">${adj}</A>`.length : 0) : m.length;
    return `<E msg="${MARK}{${sys}}">${m.slice(0, end)}</E>${m.slice(end)}`;
  });
}

/**
 * Settles the marks of a whole text. At most one is kept:
 * - a system shown by one phrase only: that phrase, with its system's message (one of each: the second);
 * - both systems shown more than once: one warning for the text (CORASMIX), at the first phrase that
 *   departs from the system the text began with; it quotes the text's first phrase.
 */
export function settleMarks<E extends GrammarError>(errors: E[], localize: (id: string) => string): E[] {
  const sysOf = (e: GrammarError) => new RegExp(`/${MARK}\\{([SL])\\}$`).exec(e.ruleId)?.[1] as System | undefined;
  const marks = errors.filter(sysOf);
  const change = marks.find((e) => sysOf(e) !== sysOf(marks[0]));
  let kept = change;
  let id = '';
  if (change) {
    const later = marks.filter((e) => sysOf(e) === sysOf(change)).length;
    const first = marks.length - later;
    if (later > 1 && first > 1) id = `${MIX}{${marks[0].errortext.replace(/ /g, '_')}}`;
    else {
      if (later > 1) kept = marks[0]; // the text's first phrase is the odd one out
      id = KEPT[sysOf(kept!)!];
    }
  }
  return errors.flatMap((e) => {
    if (!sysOf(e)) return [e];
    return e === kept ? [{ ...e, ruleId: e.ruleId.replace(/[^/]*$/, () => id), msg: localize(id) }] : [];
  });
}
