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
  const [written, verb, extra] = phrase.toLowerCase().split(/\s+/);
  if (!verb || extra) return null;
  const particle = INSTEAD[written] ?? written;
  const conditional = /^d'íosf/.test(verb); // d' goes, and the vowel is treated as any other
  const plain = conditional ? verb.slice(2) : unmutated(verb);
  const stem = DEPENDENT[plain] ?? (unmutated(DEPENDENT[unmutated(verb)] ?? '') || plain);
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
