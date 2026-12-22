// The particle and verb an irregular verb takes (CO17 5.4). With bí, déan, feic, téigh, faigh and
// abair the two go together (an bhfaca, ní dhearna, an bhfuair), so the rules that find a wrong
// pair (IRREGFORM in grammar/rialacha-ga.in) are answered with the whole phrase in one change.

/** The particles of the regular past, and the particle an irregular verb takes instead. */
const INSTEAD: Record<string, string> = {
  ar: 'an', níor: 'ní', gur: 'go', nár: 'nach', cár: 'cá', dár: 'dá', murar: 'mura', sular: 'sula',
  inar: 'ina', faoinar: 'faoina', lenar: 'lena', ónar: 'óna', trínar: 'trína',
};

/** Independent form (without its mutation) to dependent form. */
const DEPENDENT: Record<string, string> = {
  bí: 'raibh', bíomar: 'rabhamar', bíodar: 'rabhadar', bíothas: 'rabhthas',
  tá: 'fuil', táim: 'fuilim', táimid: 'fuilimid', táthar: 'fuiltear', tátar: 'fuiltear',
  rinne: 'dearna', rinneamar: 'dearnamar', rinneadar: 'dearnadar', rinneadh: 'dearnadh',
  conaic: 'faca', conac: 'faca', conaiceamar: 'facamar', conaiceadar: 'facadar', conacthas: 'facthas',
  cuaigh: 'deachaigh', cuamar: 'deachamar', cuadar: 'deachadar', cuathas: 'deachthas',
  geobhaidh: 'faighidh', geobhaimid: 'faighimid', geofar: 'faighfear', geobhfar: 'faighfear',
  geobhadh: 'faigheadh', geobhainn: 'faighinn', geofá: 'faighfeá', geobhfá: 'faighfeá',
  geobhaimis: 'faighimis', geobhaidís: 'faighidís', geofaí: 'faighfí', geobhfaí: 'faighfí',
};

/** Basic form of a verb whose past takes the dependent particle, to that past. */
const BASIC: Record<string, string> = {
  bí: 'raibh', déan: 'dearna', feic: 'faca', faigh: 'fuair', téigh: 'deachaigh', abair: 'dúirt',
};

/** Basic form of a verb with an irregular past after the regular particles, to that past. */
const REGULAR_PARTICLE: Record<string, string> = {
  tabhair: 'thug', tar: 'tháinig', thar: 'tháinig', beir: 'rug', clois: 'chuala',
};

/** Basic form (without lenition) to the past used on its own. */
const PAST: Record<string, string> = {
  ...REGULAR_PARTICLE, bí: 'bhí', déan: 'rinne', feic: 'chonaic', faigh: 'fuair', téigh: 'chuaigh', abair: 'dúirt',
};

const SUBJECT = /^(?:mé|tú|sé|sí|muid|sibh|siad)$/;

/** "dhéan mé" -> "rinne mé": the basic form used as a past tense with no particle. Lower case. */
export function irregularPast(phrase: string): string | null {
  const [verb, subject, ...rest] = phrase.toLowerCase().split(/\s+/);
  const past = PAST[unmutated(verb)];
  return past && subject && SUBJECT.test(subject) ? [past, subject, ...rest].join(' ') : null;
}

/** The irregular verbs' independent forms: their past does not go with the regular particles. */
export const IRREGULAR_FORMS: ReadonlySet<string> = new Set(Object.keys(DEPENDENT));

/** What the reason shown with an irregular verb's correction says (web/reasons.ts). */
export interface IrregularReason {
  id: 'verb-irregular' | 'verb-irregular-past' | 'verb-irregular-particle' | 'verb-irregular-tense';
  verb: string;
  /** The past tense as usually given (rinne); for -tense, the verb as written (tá). */
  form: string;
  particle: string;
  written: string;
  tense: string;
}

/** The verb and past tense behind a form in a correction, by how the form begins. */
const PASTS: [RegExp, string, string][] = [
  [/^(?:raibh|rabh)/, 'bí', 'bhí'], [/^dearn/, 'déan', 'rinne'], [/^fac/, 'feic', 'chonaic'], [/^deach/, 'téigh', 'chuaigh'],
  [/^(?:fuair|fuar)/, 'faigh', 'fuair'], [/^(?:dúirt|dúr)/, 'abair', 'dúirt'], [/^thug/, 'tabhair', 'thug'],
  [/^tháinig/, 'tar', 'tháinig'], [/^rug/, 'beir', 'rug'], [/^chual/, 'clois', 'chuala'],
];

/**
 * Which reason goes with the correction `right` ("ní dhearna") of `flagged` ("Níor dhéan"), and
 * the words it names. Null if the correction is not of one of these verbs.
 */
export function irregularReason(right: string, flagged: string): IrregularReason | null {
  const [first] = right.toLowerCase().split(', ');
  const [a, b] = first.split(/\s+/);
  const particle = b ? a : 'ní'; // níl and its forms are one word
  const verb = b ?? a;
  const [written, writtenVerb = ''] = flagged.trim().toLowerCase().split(/\s+/);
  // no particle: "rinne mé"
  if (b && SUBJECT.test(b)) {
    const name = Object.keys(PAST).find((v) => PAST[v] === a);
    return name ? { id: 'verb-irregular-past', verb: name === 'thar' ? 'tar' : name, form: a, particle: '', written: '', tense: '' } : null;
  }
  const base = { particle, written, tense: '' };
  const tense = /^níl|^(?:n-)?(?:bh)?fuil/.test(verb) ? ['bí', 'present tense']
    : /faigh(?:idh|imid|fear)$/.test(verb) ? ['faigh', 'future tense']
    : /faigh/.test(verb) ? ['faigh', 'conditional']
    : /^íos/.test(verb) ? ['ith', 'conditional'] : null;
  if (tense) return { ...base, id: 'verb-irregular-tense', verb: tense[0], form: unmutated(writtenVerb), tense: tense[1] };
  const plain = unmutated(verb);
  const found = PASTS.find(([re]) => re.test(plain) || re.test(verb));
  if (!found) return null;
  const [, name, past] = found;
  const id = Object.values(REGULAR_PARTICLE).includes(past) ? 'verb-irregular-past'
    : (name === 'abair' || name === 'faigh') && particle !== written ? 'verb-irregular-particle' : 'verb-irregular';
  return { ...base, id, verb: name, form: past };
}

/** The word without lenition or eclipsis. */
const unmutated = (w: string): string =>
  w.replace(/^bhf/, 'f').replace(/^(?:m(?=b)|g(?=c)|n(?=[dg])|b(?=p)|d(?=t)|n-)/, '').replace(/^([bcdfgmpst])h/, '$1');

const eclipsed = (w: string): string => {
  const prefix: Record<string, string> = { b: 'm', c: 'g', d: 'n', g: 'n', p: 'b', t: 'd', f: 'bh' };
  return prefix[w[0]] ? prefix[w[0]] + w : w;
};
const lenited = (w: string): string => (/^[bcdfgmpt]/.test(w) ? `${w[0]}h${w.slice(1)}` : w);

/**
 * The right phrase for "particle verb" ("ar chonaic" -> "an bhfaca"), or null if the verb is not
 * one of these. Lower case. `start`: the particle begins its clause; elsewhere ar may be the
 * relative, so both "a ..." and "an ..." are given, separated by a comma.
 */
export function irregularPhrase(phrase: string, start: boolean): string | null {
  const [first, verb, extra] = phrase.toLowerCase().split(/\s+/);
  // ár, inár, lenár (our ...) written for the particle
  const written = first.replace(/^(|in|len)ár$/, '$1ar');
  if (!verb || extra) return null;
  const particle = INSTEAD[written] ?? written;
  const conditional = /^d'íosf/.test(verb); // d' goes, and the vowel is treated as any other
  const plain = conditional ? verb.slice(2) : unmutated(verb);
  // The basic form used as a past tense, as if the verb were regular (Liam, 2026-12-22). The
  // verbs with a regular particle keep the one written (níor beir: níor rug). téigh is taken as
  // "go", not the regular téigh "heat", far the commoner verb.
  if (REGULAR_PARTICLE[plain]) return `${written} ${REGULAR_PARTICLE[plain]}`;
  const basic = written in INSTEAD || verb === 'théigh' ? BASIC[plain] : undefined;
  const stem = basic ?? DEPENDENT[plain] ?? (unmutated(DEPENDENT[unmutated(verb)] ?? '') || plain);
  // After ní the verb is lenited, except faigh, which is eclipsed (ní bhfuair, ní bhfaighidh).
  const faigh = /^(?:faigh|fuair|fuar)/.test(stem);
  let form: string;
  if (particle === 'ní' && !faigh) {
    if (/^fuil/.test(stem)) return stem === 'fuil' ? 'níl' : stem === 'fuilim' ? 'nílim' : stem === 'fuilimid' ? 'nílimid' : 'níltear';
    form = /^(?:dúirt|dúr|deir)/.test(stem) ? stem : lenited(stem);
  } else if (/^[aeiouáéíóú]/.test(stem)) {
    form = particle === 'an' || particle === 'ní' || particle === 'a' ? stem : `n-${stem}`;
  } else form = eclipsed(stem);
  const right = `${particle} ${form}`;
  return written === 'ar' && !start ? `a ${form}, ${right}` : right;
}
