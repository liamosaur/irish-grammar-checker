// Cases worked through when we changed the rules in grammar/ (test/caighdean.test.ts
// covers the Caighdeán's own example sentences).
// - `cases`: each sentence breaks the rule of An Caighdeán Oifigiúil (2017) named with
//   it, and must get exactly the one message given, with the one-click fix shown
//   (null: the message is shown but no fix is offered).
// - `clean`: correct sentences, confirmed by a reviewer, that must not be flagged.
// Add error cases when a rule is changed. Correct sentences come from real text, not made up
// for the purpose: the Caighdeán's examples (test/caighdean/) and confirmed legislation
// (test/gaois/).
//
// The sentences and their classification (error or correct) were written while working
// on the rules, not taken from the Caighdeán. A case is enforced only once a reviewer has
// confirmed it, by adding `reviewed: true`; until then it runs as a todo (it is checked
// and reported, but does not fail the suite).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Gramadoir } from '../src/engine.ts';
import { loadData } from '../src/node-data.ts';
import { analyse } from '../web/annotate.ts';
import { applyCorrection, firstFix } from '../web/corrections.ts';
import { foldForEngine } from '../web/fold.ts';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

// As in test/caighdean.test.ts: messages about the word list, not grammar.
const LEXICON_ONLY = new Set(['ANAITHNID', 'ANKOTHVOS', 'UNKNOWN', 'MOLADH', 'GRAM', 'MOIRF', 'MOIRFREIMIR', 'COMHFHOCAL', 'COMHCHAIGH']);

type Case = { section: string; text: string; rule: string; words: string; fixed: string | null; reviewed?: boolean };
const NOT_REVIEWED = 'not yet reviewed: add reviewed: true once the case is confirmed';
const cases: Case[] = [
  // dáréag is not lenited after the article, na as well as an: the fix must not be flagged back
  { section: '9.4.3', text: 'Ceann de na dháréag aspal.', rule: 'NISEIMHIU', words: 'na dháréag', fixed: 'Ceann de na dáréag aspal.', reviewed: true },
  // h before a vowel after the copula ní
  { section: '10.11.8(a)', text: 'Ní iontas ar bith é sin.', rule: 'PREFIXH', words: 'Ní iontas', fixed: 'Ní hiontas ar bith é sin.' },
  { section: '10.12.2(a)', text: 'Ní amháin go raibh sé ann.', rule: 'PREFIXH', words: 'Ní amháin', fixed: 'Ní hamháin go raibh sé ann.' },
  { section: '10.11.8(c)', text: 'Ní aithne go haontíos.', rule: 'PREFIXH', words: 'Ní aithne go haontíos', fixed: 'Ní haithne go haontíos.' },
  { section: 'Tábla 10E', text: 'Ní uair chairde í.', rule: 'PREFIXH', words: 'Ní uair chairde', fixed: 'Ní huair chairde í.' },
  { section: '10.13.2', text: 'Ní eo é an rud.', rule: 'PREFIXH', words: 'Ní eo', fixed: 'Ní heo é an rud.' },
  // ná, not na, before the imperative, with h before a vowel
  { section: '10.14.1', text: 'Na abair é.', rule: 'NAIMPER', words: 'Na abair', fixed: 'Ná habair é.' },
  { section: '10.14.1', text: 'Na habair leis é.', rule: 'NAIMPER', words: 'Na habair', fixed: 'Ná habair leis é.' },
  { section: '10.14.1', text: 'Na déan é.', rule: 'NAIMPER', words: 'Na déan', fixed: 'Ná déan é.' },
  { section: '10.14.1', text: 'Na bí buartha.', rule: 'NAIMPER', words: 'Na bí', fixed: 'Ná bí buartha.' },
  { section: '10.14.1', text: 'Suigh síos agus na bí buartha.', rule: 'NAIMPER', words: 'na bí', fixed: 'Suigh síos agus ná bí buartha.' },
  { section: '10.14.1', text: 'Na hól é.', rule: 'NAIMPER', words: 'Na hól', fixed: 'Ná hól é.' },
  // h before a vowel after an ordinal
  { section: '10.11.2(a)', text: 'Tá an t-ochtú eagrán den iris ar fáil anois.', rule: 'PREFIXH', words: 't-ochtú eagrán', fixed: 'Tá an t-ochtú heagrán den iris ar fáil anois.' },
  { section: '10.11.2(a)', text: 'Déanaigí an ceathrú alt a léamh.', rule: 'PREFIXH', words: 'an ceathrú alt', fixed: 'Déanaigí an ceathrú halt a léamh.' },
  // dís lenites what follows
  { section: '10.2.7', text: 'Bhí dís fear ann.', rule: 'SEIMHIU', words: 'dís fear', fixed: 'Bhí dís fhear ann.' },
  // eclipsis after go in set phrases
  { section: '10.6.4(b)', text: 'Cath go díth ab ea é.', rule: 'URU', words: 'go díth', fixed: 'Cath go ndíth ab ea é.' },
  // in before an abbreviation; i with eclipsis before a Gaelicised name (a hint)
  { section: '10.6.4(a)(ii)', text: 'Cá mhéad stát atá i SAM?', rule: 'BACHOIR', words: 'i SAM', fixed: 'Cá mhéad stát atá in SAM?' },
  { section: '10.6.4(a)(iii)', text: 'Chaith sí seachtain ag obair in Tamhlacht.', rule: 'WEAKBACHOIRIN', words: 'in Tamhlacht', fixed: null },
  // mb', not mba, before a noun or adjective beginning with a vowel
  { section: '7.2.2B(b)', text: 'Dúirt sé go mba altra cáilithe í.', rule: 'BACHOIR', words: 'mba altra', fixed: "Dúirt sé go mb'altra cáilithe í." },
  { section: '7.3.5', text: 'Dá mba fhear saibhir é, thabharfadh sé síntiús.', rule: 'BACHOIR', words: 'mba fhear', fixed: "Dá mb'fhear saibhir é, thabharfadh sé síntiús." },
  // the adjective after an adverb is not lenited
  { section: '4.3.5', text: 'Maidin sách fhuar a bhí ann.', rule: 'NISEIMHIU', words: 'sách fhuar', fixed: 'Maidin sách fuar a bhí ann.' },
  // ... nor is the adverb itself (4.3.5's examples; 10.3.1(a) lenites only an adjective)
  { section: '4.3.5', text: 'Maidin shách fuar a bhí ann.', rule: 'NISEIMHIU', words: 'Maidin shách fuar', fixed: 'Maidin sách fuar a bhí ann.' },
  { section: '4.3.5', text: 'Bliain chuibheasach tirim atá uainn.', rule: 'NISEIMHIU', words: 'Bliain chuibheasach tirim', fixed: 'Bliain cuibheasach tirim atá uainn.' },
  { section: '4.3.5', text: 'Is bean mheasartha saibhir í.', rule: 'NISEIMHIU', words: 'bean mheasartha saibhir', fixed: 'Is bean measartha saibhir í.' },
  // an adjectival phrase is not lenited
  { section: '4.3.7', text: 'Tá tuarascáil chothrom le dáta againn.', rule: 'NISEIMHIU', words: 'chothrom le dáta', fixed: 'Tá tuarascáil cothrom le dáta againn.' },
  // dá lenites the comparative form
  { section: '4.8.3', text: 'Dá críonna é, níor éirigh an gnó leis.', rule: 'SEIMHIU', words: 'Dá críonna', fixed: 'Dá chríonna é, níor éirigh an gnó leis.' },
  // a predicative adjective is not lenited
  { section: '4.11', text: 'Tá an aimsir fhuar.', rule: 'NISEIMHIU', words: 'Tá an aimsir fhuar', fixed: 'Tá an aimsir fuar.' },
  { section: '4.11', text: 'An bhfuil an aimsir fhuar?', rule: 'NISEIMHIU', words: 'bhfuil an aimsir fhuar', fixed: 'An bhfuil an aimsir fuar?' },
  // ... but an attributive one is, as before
  { section: '10.3.1(a)', text: 'Tá an aimsir fuar ag teacht.', rule: 'SEIMHIU', words: 'aimsir fuar', fixed: 'Tá an aimsir fhuar ag teacht.' },
  // h after ní only on the listed words (as before)
  { section: '10.11.8', text: 'Ní hamadán é.', rule: 'NIAITCH', words: 'hamadán', fixed: 'Ní amadán é.' },
  // b' before a vowel, written joined to the next word
  { section: '7.2.1B(c)', text: 'Ba eol duit é.', rule: 'BACHOIR', words: 'Ba eol', fixed: "B'eol duit é." },
  // h after ná on an imperative beginning with a vowel
  { section: '10.14.1', text: 'Ná óltar sa Dánlann.', rule: 'PREFIXH', words: 'Ná óltar', fixed: 'Ná hóltar sa Dánlann.' },
  // sular, not sularb, before a consonant (sularb is tagged as the copula in grammar/lexicon-corrections.tsv)
  { section: '7.3.3', text: 'Sularb mian leat é, abair.', rule: 'BACHOIR', words: 'Sularb mian', fixed: 'Sular mian leat é, abair.' },
  // a verbal-noun unit after the article: genitive mutation in genitive position, none in the nominative
  { section: '3.3.1(b)', text: 'Bhí sé le linn an cur síos.', rule: 'GENITIVE', words: 'le linn an cur síos', fixed: null },
  { section: '3.3.1(b)', text: 'Rinne sé an chur síos.', rule: 'NISEIMHIU', words: 'an chur síos', fixed: 'Rinne sé an cur síos.' },
  { section: '3.3.1(b)', text: 'Bhí an éirí amach ann.', rule: 'PREFIXT', words: 'an éirí amach', fixed: 'Bhí an t-éirí amach ann.' },
  // h after le, as before, but not on an abbreviation (see clean)
  { section: '10.11.3', text: 'Tá sé le Aoife.', rule: 'PREFIXH', words: 'le Aoife', fixed: 'Tá sé le hAoife.' },
  // the genitive after a compound preposition, as before, unless a + verbal noun follows (see clean)
  { section: '3.3.2(a)', text: 'Cuideachta áitiúil atá i mbun an teach.', rule: 'GENITIVE', words: 'i mbun an teach', fixed: null },
  // an adjective after a feminine noun is lenited, as before (the ag + verbal noun exception does not apply)
  { section: '10.3.1(a)', text: 'Is bean cabhrach í.', rule: 'SEIMHIU', words: 'bean cabhrach', fixed: 'Is bean chabhrach í.' },
  // the genitive adjective after a definite genitive, as before, when not predicative after bí
  { section: '4.4.1', text: 'Chonaic mé teach an fhir mór.', rule: 'GENITIVE', words: 'an fhir mór', fixed: null },
  { section: '4.4.1', text: 'Tá teach an fhir mór ann.', rule: 'GENITIVE', words: 'an fhir mór', fixed: null },
  // the same after na mná (genitive singular or nominative plural): an adjective with no plural form
  // shows the genitive singular (hata na mná bige); the lenited form is reported first, then the case
  { section: '4.2.2', text: 'Chonaic mé colpaí na mná beag.', rule: 'GENITIVE', words: 'na mná beag', fixed: null, reviewed: true },
  { section: '4.2.2', text: 'Chonaic mé colpaí na mná bheag.', rule: 'NISEIMHIU', words: 'bheag', fixed: 'Chonaic mé colpaí na mná beag.', reviewed: true },
  { section: '4.7', text: 'Tá teach na mná mór ar díol.', rule: 'GENITIVE', words: 'na mná mór', fixed: null, reviewed: true },
  // the direct relative a when the noun is the subject or object of the verb: ar with no pronoun in
  // the clause referring back to the noun (a hint)
  { section: '11.2.1(a)', text: 'Sin an fear ar bhris an fhuinneog.', rule: 'WEAKBACHOIRA', words: 'ar bhris an fhuinneog', fixed: 'Sin an fear a bhris an fhuinneog.' },
  { section: '11.2.1(b)', text: 'Sin é an dán ar chum an file.', rule: 'WEAKBACHOIRA', words: 'ar chum an file', fixed: 'Sin é an dán a chum an file.' },
  // a noun joined to a verbal noun by a stays nominative (3.3.2(a)); the genitive otherwise
  { section: '3.3.2(a)', text: 'Tharla sé le linn an chluiche a imirt.', rule: 'NISEIMHIU', words: 'an chluiche', fixed: 'Tharla sé le linn an cluiche a imirt.' },
  { section: '10.2.1', text: 'Tharla sé le linn an cluiche.', rule: 'SEIMHIU', words: 'an cluiche', fixed: 'Tharla sé le linn an chluiche.' },
  // a simple preposition that does not take the genitive, as before (d'ainneoin now does)
  { section: '3.3.2(b)', text: 'Chuaigh sé ar na scoile.', rule: 'NOGENITIVE', words: 'ar na scoile', fixed: null },
  // a masculine genitive singular in a slender consonant is spelt like a first-declension plural
  // (2.1.3(b)(i)), which the dictionaries don't give for many nouns: a hint, without the article
  // or after na (Gaois, Citizens Information); after the singular article it is still an error
  { section: '2.1.3(b)(i)', text: 'Deireadh a chur le hamhrais.', rule: 'WEAKNOGENITIVE', words: 'le hamhrais', fixed: null, reviewed: true },
  { section: '2.1.3(b)(i)', text: 'Tá cártaí páirceála Eorpacha ar fáil do dhaoine le míchumais áirithe agus do dhaoine atá cláraithe dall, is cuma más tiománaithe nó paisinéirí iad.', rule: 'WEAKNOGENITIVE', words: 'le míchumais', fixed: null, reviewed: true },
  // still an error when BuNaMo gives the noun a plural spelt differently (cineál: cineálacha)
  { section: '2.1.3(b)(i)', text: 'Is féidir leat a thuilleadh a léamh faoi chineáil tionóntachtaí anseo.', rule: 'NOGENITIVE', words: 'faoi chineáil', fixed: null, reviewed: true },
  { section: '1.4.1', text: 'Ról an Bhainc Ceannais na hÉireann Tá ról ag an Bhainc Ceannais na hÉireann i bhforálacha an Achta um Chosaint Tomhaltóirí 2007 a fhorfheidhmiú i réimse na seirbhísí airgeadais.', rule: 'NOGENITIVE', words: 'ag an Bhainc', fixed: null, reviewed: true },
  // a lenited adjective after a masculine noun and a trade name is still reported
  { section: '3.1.5', text: 'Bhí an fear Excel chéanna ann.', rule: 'NISEIMHIU', words: 'chéanna', fixed: 'Bhí an fear Excel céanna ann.' },
  // t- on aon, aonú, ochtú, ochtar, ochtó after an in the nominative, as before; not in the genitive after a noun (see clean)
  { section: '9.3.7(a)', text: 'Tá an aon leabhar amháin agam.', rule: 'PREFIXT', words: 'an aon leabhar', fixed: 'Tá an t-aon leabhar amháin agam.' },
  { section: '9.5.4(c)', text: 'Bhí an ochtú haois déag ann.', rule: 'PREFIXT', words: 'an ochtú haois', fixed: 'Bhí an t-ochtú haois déag ann.' },
  { section: '9.4.3(b)', text: 'Bhí an ochtar daltaí ann.', rule: 'PREFIXT', words: 'an ochtar', fixed: 'Bhí an t-ochtar daltaí ann.' },
  // ordinals above 100 (9.5.3): céad the cardinal unlenited, but lenited in the genitive; h after míliú
  { section: '9.5.4(d)', text: 'beithígh an céad is ceathrú feirmeoir', rule: 'SEIMHIU', words: 'an céad', fixed: 'beithígh an chéad is ceathrú feirmeoir' },
  // dáréag is lenited, but not after the article, aon or céad
  { section: '10.3.3', text: 'Roghnaigh siad dáréag chun bheith páirteach sa chomórtas.', rule: 'BACHOIR', words: 'dáréag', fixed: 'Roghnaigh siad dháréag chun bheith páirteach sa chomórtas.' },
  { section: '9.4.2', text: 'Bhí an dháréag ann.', rule: 'NISEIMHIU', words: 'an dháréag', fixed: 'Bhí an dáréag ann.' },
  { section: '9.4.2', text: 'an chéad dháréag', rule: 'NIDARASEIMHIU', words: 'chéad dháréag', fixed: 'an chéad dáréag' },
  // faoin and ón are faoi and ó with the article
  { section: '1.4.1', text: 'Labhair mé faoin fear.', rule: 'URU', words: 'faoin fear', fixed: 'Labhair mé faoin bhfear.' },
  { section: '1.4.1', text: 'Fuair mé é ón fear.', rule: 'URU', words: 'ón fear', fixed: 'Fuair mé é ón bhfear.' },
  { section: '9.5.1(b)(i)', text: 'Labhair mé faoin céad duine.', rule: 'URU', words: 'faoin céad', fixed: 'Labhair mé faoin gcéad duine.' },
  { section: '9.5.1(b)(i)', text: 'Fuair mé é ón céad duine.', rule: 'URU', words: 'ón céad', fixed: 'Fuair mé é ón gcéad duine.' },
  // céad after the article: lenited, or eclipsed after a preposition as any noun is
  { section: '9.5.1(b)', text: 'Seo iad na céad rialacha.', rule: 'SEIMHIU', words: 'na céad', fixed: 'Seo iad na chéad rialacha.' },
  { section: '9.5.1(b)', text: 'Ba é sin an céad phictiúr a dhíol sé riamh.', rule: 'SEIMHIU', words: 'an céad', fixed: 'Ba é sin an chéad phictiúr a dhíol sé riamh.' },
  { section: '9.5.1(b)(i)', text: 'Labhair mé leis an céad duine.', rule: 'URU', words: 'leis an céad', fixed: 'Labhair mé leis an gcéad duine.' },
  // a feminine noun that 10.2.7 does not exempt: a hint
  { section: '10.2.7', text: 'Tá stíl maireachtála nua aici.', rule: 'WEAKSEIMHIUGEN', words: 'stíl maireachtála', fixed: 'Tá stíl mhaireachtála nua aici.' },
  // before a unit of measurement céad may mean "hundred": a hint
  { section: '9.5.1(b)', text: 'Rith sé an céad méadar.', rule: 'WEAKSEIMHIUCEAD', words: 'an céad méadar', fixed: 'Rith sé an chéad méadar.' },
  // lenition that CO17 10.2.7 rules out and focloir.ie uses: a hint
  { section: '10.2.7(c)', text: 'Tá scoil bhuachaillí ann.', rule: 'WEAKNISEIMHIU', words: 'scoil bhuachaillí', fixed: 'Tá scoil buachaillí ann.' },
  { section: '10.2.7(e)', text: 'Tá scian bhúistéara ann.', rule: 'WEAKNISEIMHIU', words: 'scian bhúistéara', fixed: 'Tá scian búistéara ann.' },
  { section: '10.2.7(j)', text: 'Tá comhairle chontae ann.', rule: 'WEAKNISEIMHIU', words: 'comhairle chontae', fixed: 'Tá comhairle contae ann.' },
  { section: '10.2.7(g)', text: 'Tá airde bhalla tábhachtach.', rule: 'WEAKNISEIMHIU', words: 'airde bhalla', fixed: 'Tá airde balla tábhachtach.' },
  { section: '10.2.7(g)', text: 'Tá sábháilteacht bhóthair tábhachtach.', rule: 'WEAKNISEIMHIU', words: 'sábháilteacht bhóthair', fixed: 'Tá sábháilteacht bóthair tábhachtach.' },
  { section: '10.2.7(j)', text: 'Tá an scéim mharcála ann.', rule: 'WEAKNISEIMHIU', words: 'scéim mharcála', fixed: 'Tá an scéim marcála ann.' },
  // don, den lenite céad as well as a noun
  { section: '1.4.1', text: 'Thug sé leabhar don céad duine.', rule: 'SEIMHIU', words: 'don céad', fixed: 'Thug sé leabhar don chéad duine.' },
  { section: '1.4.1', text: 'Tháinig sé den céad uair.', rule: 'SEIMHIU', words: 'den céad', fixed: 'Tháinig sé den chéad uair.' },
  // a plural no dictionary gives, spelled like a subjunctive: named, with no fix
  { section: 'FGB toimhde', text: 'Tá na toimhdí ann.', rule: 'NODICTPLURAL', words: 'toimhdí', fixed: null },
  { section: '9.5.1(b)', text: 'Cé leis an céad teach?', rule: 'SEIMHIU', words: 'Cé leis an céad', fixed: 'Cé leis an chéad teach?' },
  { section: '9.5.3', text: 'Seo an míliú eitilt.', rule: 'PREFIXH', words: 'an míliú eitilt', fixed: 'Seo an míliú heitilt.' },
  { section: '10.2.1', text: 'Bhí an céad fear ann.', rule: 'SEIMHIU', words: 'an céad', fixed: 'Bhí an chéad fear ann.' },
  { section: '9.2.3', text: 'Tá trí déag litir san fhocal seo.', rule: 'INPHRASE', words: 'trí déag', fixed: null },
  { section: '3.1.2', text: 'Chonaic mé fear sin inné.', rule: 'NEEDART', words: 'fear sin', fixed: 'Chonaic mé an fear sin inné.' },
  { section: '1.1.5(a)', text: 'Tháinig an Ombudsman isteach.', rule: 'PREFIXT', words: 'an Ombudsman', fixed: 'Tháinig an tOmbudsman isteach.' },
  { section: '1.1.4', text: 'Léigh mé na athbhreithnithe go léir.', rule: 'PREFIXH', words: 'na athbhreithnithe', fixed: 'Léigh mé na hathbhreithnithe go léir.' },
  // a list of adjectives after a masculine noun: a lenited one is still reported
  { section: '4.2', text: 'Chonaic mé fear láidir, chiallmhar inné.', rule: 'NISEIMHIU', words: 'chiallmhar', fixed: 'Chonaic mé fear láidir, ciallmhar inné.' },
  // ar líne is one adjective; without the article, seo still needs it
  { section: '3.1.2', text: 'Tá acmhainn ar líne seo ar fáil.', rule: 'NEEDART', words: 'acmhainn ar líne seo', fixed: null },
  // an ordinal may follow any preposition; an ordinary adjective is still reported
  { section: '9.5', text: 'Thug sé do mór é.', rule: 'CUPLA', words: 'do mór', fixed: null },
  // after the possessive dár (de/do + ár) a missing eclipsis is still reported; the particle dár takes a past verb
  { section: '8.3.5', text: 'Thugamar dár páistí é.', rule: 'URU', words: 'dár páistí', fixed: 'Thugamar dár bpáistí é.' },
  // céanna does not inflect; an adjective that does is still reported in the nominative
  { section: '4.3', text: 'Bhí sé ann oíche na gaoithe mór.', rule: 'GENITIVE', words: 'na gaoithe mór', fixed: null },
  // after gan a noun qualified by an adjective is not lenited; a verbal adjective starting its own phrase does not count
  { section: '1.2', text: 'Bhí sé gan bhia maith.', rule: 'NISEIMHIU', words: 'gan bhia maith', fixed: 'Bhí sé gan bia maith.' },
  // the article with Márta, Bealtaine, Meitheamh, Samhain and Nollaig after mí, and not with the others
  { section: '1.1.5(f)', text: 'Bhí sé ann i mí Bealtaine.', rule: 'NEEDART', words: 'mí Bealtaine', fixed: 'Bhí sé ann i mí na Bealtaine.' },
  { section: '1.1.5(f)', text: 'Bhí sé ann i mí Nollag.', rule: 'NEEDART', words: 'mí Nollag', fixed: 'Bhí sé ann i mí na Nollag.' },
  { section: '1.1.5(f)', text: 'Bhí sé ann i mí Mhárta.', rule: 'NEEDART', words: 'mí Mhárta', fixed: 'Bhí sé ann i mí an Mhárta.' },
  // the article a feminine genitive or a plural takes is na, and it goes before the noun that lacks it
  { section: '3.1.4', text: 'Bhí sé i gcathair Gaillimhe.', rule: 'NEEDART', words: 'Gaillimhe', fixed: 'Bhí sé i gcathair na Gaillimhe.' },
  { section: '3.1.4', text: 'Labhair sé le rialtas Fraince.', rule: 'NEEDART', words: 'Fraince', fixed: 'Labhair sé le rialtas na Fraince.' },
  { section: '3.1.4', text: 'Bhí sé i gContae Cláir.', rule: 'NEEDART', words: 'gContae Cláir', fixed: 'Bhí sé i gContae an Cláir.' },
  // one article only: the first may be part of sa or san
  { section: '1.5.2', text: 'Bhí sé ann sa mhí na Bealtaine.', rule: 'ONEART', words: 'sa mhí na Bealtaine', fixed: 'Bhí sé ann i mí na Bealtaine.' },
  { section: '1.5.2', text: 'Bhí sé san oifig an rialtais.', rule: 'ONEART', words: 'san oifig an rialtais', fixed: 'Bhí sé in oifig an rialtais.' },
  // or den, don, faoin, ón or sna; a mutation the preposition itself asks for is a note of its own
  { section: '1.5.2', text: 'Fuair sé litir ón mhuintir na háite.', rule: 'ONEART', words: 'ón mhuintir na háite', fixed: 'Fuair sé litir ó mhuintir na háite.' },
  { section: '1.5.2', text: 'Tá sé faoin gcathair na Gaillimhe.', rule: 'ONEART', words: 'faoin gcathair na Gaillimhe', fixed: 'Tá sé faoi cathair na Gaillimhe.' },
  { section: '1.5.2', text: 'Thug sé don bhean an tí é.', rule: 'ONEART', words: 'don bhean an tí', fixed: 'Thug sé do bhean an tí é.' },
  { section: '1.5.2', text: 'Bhain sé an glas den doras an tí.', rule: 'ONEART', words: 'den doras an tí', fixed: 'Bhain sé an glas de doras an tí.' },
  { section: '1.5.2', text: 'Bhí siad sna sráideanna na cathrach.', rule: 'ONEART', words: 'sna sráideanna na cathrach', fixed: 'Bhí siad i sráideanna na cathrach.' },
  // ár, inár, lenár (our) for the particles ar, inar, lenar before a verb; ar before a verb does not eclipse
  { section: '10.4.2', text: 'Sin é an teach inár chónaigh sé.', rule: 'BACHOIR', words: 'inár chónaigh', fixed: 'Sin é an teach inar chónaigh sé.' },
  { section: '10.4.2', text: 'Cén teanga lenár tógadh thú?', rule: 'BACHOIR', words: 'lenár tógadh', fixed: 'Cén teanga lenar tógadh thú?' },
  { section: '10.4.2', text: 'Sin é an fear ár cheannaigh Seán a charr.', rule: 'BACHOIR', words: 'ár cheannaigh', fixed: 'Sin é an fear ar cheannaigh Seán a charr.' },
  { section: '10.4.2', text: 'Sin é an teach inár raibh sé.', rule: 'BACHOIR', words: 'inár raibh', fixed: 'Sin é an teach ina raibh sé.' },
  { section: '10.4.2', text: 'Sin é an fear ar dtug mé an leabhar dó.', rule: 'SEIMHIU', words: 'ar dtug', fixed: 'Sin é an fear ar thug mé an leabhar dó.' },
  { section: '1.1.5(f)', text: 'Bhí sé ann i mí an Deireadh Fómhair.', rule: 'BADART', words: 'mí an Deireadh Fómhair', fixed: null },
  { section: '1.1.5(f)', text: 'Bhí sé ann i mí an Mheán Fómhair.', rule: 'BADART', words: 'mí an Mheán Fómhair', fixed: null },
  // CO17 chapter 1 review: gan + the article takes the nominative, so no eclipsis
  { section: '1.3.2', text: 'Bhí sé gan an gcarr.', rule: 'NIURU', words: 'gcarr', fixed: 'Bhí sé gan an carr.' },
  { section: '1.3.5', text: 'Tháinig sé fara na gardaí.', rule: 'BACHOIR', words: 'fara na', fixed: 'Tháinig sé fairis na gardaí.' },
  { section: '1.1.4', text: 'Labhair an t-Albanach liom.', rule: 'NOHYPHEN', words: 't-Albanach', fixed: null },
  { section: '1.1.5(i)', text: 'Is tír álainn í Frainc.', rule: 'NEEDART', words: 'Frainc', fixed: null },
  { section: '1.1.5(i)', text: 'Is tír álainn í an Frainc.', rule: 'SEIMHIU', words: 'an Frainc', fixed: null },
  { section: '1.1.5(i)', text: 'Is tír álainn í Albáin.', rule: 'NEEDART', words: 'Albáin', fixed: null },
  { section: '1.1.5(i)', text: 'Chuaigh sé go dtí Congó.', rule: 'NEEDART', words: 'Congó', fixed: null },
  { section: '1.1.5(i)', text: 'I Muir Chairib atá Bahámaí.', rule: 'NEEDART', words: 'Bahámaí', fixed: null },
  { section: '1.1.5(i)', text: 'Chuaigh sé go dtí an Iosrael.', rule: 'BADART', words: 'an Iosrael', fixed: null },
  { section: '1.3.2', text: 'Rinne sé mar an céanna.', rule: 'URU', words: 'mar an céanna', fixed: null },
  { section: '1.1.5(e)', text: 'Bhí mé ag caint leis an Dé Céadaoin seo caite.', rule: 'BADART', words: 'an Dé Céadaoin', fixed: null },
  { section: '1.1.5(e)', text: 'Tháinig sé Dé Déardaoin.', rule: 'BACHOIR', words: 'Dé Déardaoin', fixed: 'Tháinig sé Déardaoin.' },
  // CO17 chapter 5 review: the independent past, conditional and past habitual are lenited
  { section: '5.1.7', text: 'Siúlamar abhaile.', rule: 'SEIMHIU', words: 'Siúlamar', fixed: 'Shiúlamar abhaile.' },
  { section: '5.1.7', text: 'Beadh sé sásta.', rule: 'SEIMHIU', words: 'Beadh', fixed: 'Bheadh sé sásta.' },
  { section: '5.1.7', text: 'Tháinig sé agus ceannaigh sé carr.', rule: 'SEIMHIU', words: 'ceannaigh sé', fixed: null },
  { section: '5.1.7', text: 'Ól sé an bainne.', rule: 'PREFIXD', words: 'Ól sé', fixed: null },
  { section: '10.4', text: 'Níor buail mé é.', rule: 'SEIMHIU', words: 'Níor buail', fixed: 'Níor bhuail mé é.' },
  { section: '10.4', text: 'Cár fág tú é?', rule: 'SEIMHIU', words: 'Cár fág', fixed: 'Cár fhág tú é?' },
  { section: '10.4', text: 'An fear dár cuir mé ceist.', rule: 'SEIMHIU', words: 'dár cuir', fixed: 'An fear dár chuir mé ceist.' },
  { section: '10.4', text: 'Sular tosaigh sé.', rule: 'SEIMHIU', words: 'Sular tosaigh', fixed: 'Sular thosaigh sé.' },
  { section: '10.4', text: 'Murar buail sé é.', rule: 'SEIMHIU', words: 'Murar buail', fixed: 'Murar bhuail sé é.' },
  { section: '5.4.5(a)', text: 'Níor fhuair sé é.', rule: 'BACHOIR', words: 'Níor fhuair', fixed: 'Ní bhfuair sé é.' },
  { section: '5.4.5(b)', text: 'Ní dheirim é sin.', rule: 'NISEIMHIU', words: 'dheirim', fixed: 'Ní deirim é sin.' },
  { section: '5.1.10', text: 'Táimid muid anseo.', rule: 'MUID', words: 'Táimid muid', fixed: null },
  // the unmutated subjunctive read as a noun, shown to be a verb by its subject pronoun
  { section: '5.1.5', text: 'Mura cuire tú, ní bhainfidh tú.', rule: 'URU', words: 'Mura cuire tú', fixed: null },
  // the relative a + a past that is also a noun or an imperative; m and s take lenition
  { section: '5.1.8', text: 'Tá an fear a ceannaigh an carr anseo.', rule: 'CLAOCHLU', words: 'a ceannaigh', fixed: null },
  { section: '5.1.8', text: 'Sin an fear a mol an obair.', rule: 'SEIMHIU', words: 'a mol', fixed: 'Sin an fear a mhol an obair.' },
  // CO17 chapter 9 review
  { section: '9.3.1(f)', text: 'Tá ceithre leabhar dhéag agam.', rule: 'NISEIMHIU', words: 'leabhar dhéag', fixed: 'Tá ceithre leabhar déag agam.' },
  { section: '9.3.5(b)', text: 'Dún na ocht bhfuinneog.', rule: 'PREFIXH', words: 'na ocht', fixed: 'Dún na hocht bhfuinneog.' },
  { section: '9.3.9(a)', text: 'Tá fiche bhád sa chuan.', rule: 'NISEIMHIU', words: 'fiche bhád', fixed: 'Tá fiche bád sa chuan.' },
  { section: '9.3.10(c)', text: 'Tá fiche a dhá bád sa chuan.', rule: 'BACHOIR', words: 'a dhá', fixed: 'Tá fiche a dó bád sa chuan.' },
  { section: '9.6.1', text: 'Tá ceithre cúigiú den obair déanta.', rule: 'SEIMHIU', words: 'ceithre cúigiú', fixed: 'Tá ceithre chúigiú den obair déanta.' },
  { section: '9.6.1', text: 'Tá naoi deichiú den obair déanta.', rule: 'URU', words: 'naoi deichiú', fixed: 'Tá naoi ndeichiú den obair déanta.' },
  // CO17 chapter 10 review
  { section: '10.2.5', text: 'Socraigh sí gan géilleadh.', rule: 'SEIMHIU', words: 'Socraigh sí', fixed: null },
  { section: '10.2.5', text: 'Bí mise anseo inné.', rule: 'SEIMHIU', words: 'Bí mise', fixed: null },
  { section: '10.2.2', text: 'Maith sibh, a feara!', rule: 'WEAKSEIMHIUVOC', words: 'a feara', fixed: 'Maith sibh, a fheara!' },
  // after seo/sin the article starts a new noun phrase: the nominative takes t- (1.2)
  { section: '1.2', text: 'Is é sin an ainm atá air.', rule: 'PREFIXT', words: 'an ainm', fixed: 'Is é sin an t-ainm atá air.' },
  // CO17 chapter 3 review: bí before a noun phrase is the past; the article before the genitive of Alban, Gaillimhe
  { section: '5.1.7', text: 'Bí na fir shlándála ar tí na doirse a dhúnadh.', rule: 'SEIMHIU', words: 'Bí na', fixed: 'Bhí na fir shlándála ar tí na doirse a dhúnadh.' },
  { section: '3.1.4', text: 'Bhuaigh foireann Alban an cluiche.', rule: 'NEEDART', words: 'Alban', fixed: null },
  { section: '3.1.4', text: 'Tá sé i lár cathair Gaillimhe.', rule: 'NEEDART', words: 'Gaillimhe', fixed: 'Tá sé i lár cathair na Gaillimhe.' },
  // CO17 chapter 4 review
  { section: '4.3.5', text: 'Maidin sách fuar a bí ann.', rule: 'SEIMHIU', words: 'a bí', fixed: 'Maidin sách fuar a bhí ann.' },
  { section: '4.8.1', text: 'Bhí sé ní ba mór ná sin.', rule: 'SEIMHIU', words: 'ní ba mór', fixed: 'Bhí sé ní ba mhór ná sin.' },
  // CO17 chapter 11 review
  { section: '11.9', text: 'Ní dearna mé aon ní.', rule: 'SEIMHIU', words: 'Ní dearna mé', fixed: 'Ní dhearna mé aon ní.' },
  { section: '11.3.1(f)', text: 'Cad ina thaobh a dearna tú sin?', rule: 'URU', words: 'a dearna tú', fixed: 'Cad ina thaobh a ndearna tú sin?' },
  { section: '11.2.1(f)', text: 'Déanfar an obair de réir a céile.', rule: 'SEIMHIU', words: 'de réir a céile', fixed: 'Déanfar an obair de réir a chéile.' },
  // CO17 chapter 8 review
  { section: '8.2.2', text: 'Chonaic mé tú inné.', rule: 'SEIMHIU', words: 'Chonaic mé tú', fixed: 'Chonaic mé thú inné.' },
  { section: '8.2.2', text: 'Aithním tú go maith.', rule: 'SEIMHIU', words: 'Aithním tú', fixed: 'Aithním thú go maith.' },
  { section: '8.3.1', text: 'Chaill siad a cluichesean.', rule: 'CLAOCHLU', words: 'a cluichesean', fixed: null },
  { section: '8.3.2', text: 'Tá a teach siadsan mór.', rule: 'CLAOCHLU', words: 'a teach siadsan', fixed: null },
  { section: '8.5.1', text: 'Cad mar geall ar an gceann seo?', rule: 'SEIMHIU', words: 'mar geall', fixed: 'Cad mar gheall ar an gceann seo?' },
  // CO17 chapter 7 review
  { section: '7.2.2', text: 'Dúirt Eoin go mba cheart é a díol.', rule: 'SEIMHIU', words: 'é a díol', fixed: 'Dúirt Eoin go mba cheart é a dhíol.' },
  { section: '7.2.3', text: 'Sin an carr ba cheart duit a ceannach.', rule: 'SEIMHIU', words: 'duit a ceannach', fixed: 'Sin an carr ba cheart duit a cheannach.' },
  { section: '7.3.1', text: 'Cár tairbhe duit é?', rule: 'SEIMHIU', words: 'Cár tairbhe', fixed: 'Cár thairbhe duit é?' },
  // CO17 chapters 6 and 2 review
  { section: '6.1.1(d)', text: 'Cén caoi a bhfuil tú?', rule: 'SEIMHIU', words: 'Cén caoi', fixed: 'Cén chaoi a bhfuil tú?' },
  // a lenited noun opening a clause before the article: a noun used for the verb (a hint)
  { section: '5.1.7', text: 'Thuairisc an fear go raibh sé tinn.', rule: 'WEAKNOUNVERB', words: 'Thuairisc an', fixed: null },
  // ag between a copula predicate with a prepositional pronoun and its verbal noun (the sentences are made up)
  { section: '10.2.13, 7.3.2', text: 'Is maith liom ag dul ar scoil.', rule: 'NOAGVN', words: 'Is maith liom ag dul', fixed: 'Is maith liom dul ar scoil.' },
  { section: '10.2.13, 7.3.2', text: 'Ba mhaith liom ag dul ar scoil.', rule: 'NOAGVN', words: 'Ba mhaith liom ag dul', fixed: 'Ba mhaith liom dul ar scoil.' },
  { section: '10.2.13, 7.3.2', text: 'Is fearr liom ag imirt peile.', rule: 'NOAGVN', words: 'Is fearr liom ag imirt', fixed: 'Is fearr liom imirt peile.' },
  { section: '10.2.13, 7.3.2', text: 'Ní féidir liom ag obair anocht.', rule: 'NOAGVN', words: 'Ní féidir liom ag obair', fixed: 'Ní féidir liom obair anocht.' },
  { section: '10.2.13, 7.3.2', text: 'Ba cheart dom ag dul abhaile.', rule: 'NOAGVN', words: 'Ba cheart dom ag dul', fixed: 'Ba cheart dom dul abhaile.' },
  { section: '10.2.13, 7.3.2', text: 'Is gá dóibh ag fanacht anseo.', rule: 'NOAGVN', words: 'Is gá dóibh ag fanacht', fixed: 'Is gá dóibh fanacht anseo.' },
  // a copula phrase with le and no subject after it (a hint; the first sentence is Liam's, 2026-12-26, the others made up)
  { section: '10.2.7', text: 'Is fuath le bean an tí.', rule: 'WEAKNOSUBJECT', words: 'Is fuath le bean an tí', fixed: null, reviewed: true },
  { section: '10.2.7', text: 'Is fuath le Máire na gloine.', rule: 'WEAKNOSUBJECT', words: 'Is fuath le Máire na gloine', fixed: null },
  { section: '10.2.7', text: 'Is maith le muintir na háite.', rule: 'WEAKNOSUBJECT', words: 'Is maith le muintir na háite', fixed: null },
  { section: '10.2.7', text: 'Ní maith le bean an tí mhóir.', rule: 'WEAKNOSUBJECT', words: 'Ní maith le bean an tí mhóir', fixed: null },
  { section: '10.2.7', text: 'Is fuath le Máire.', rule: 'WEAKNOSUBJECT', words: 'Is fuath le Máire', fixed: null },
  { section: '10.2.7', text: 'Is maith le mo mháthair.', rule: 'WEAKNOSUBJECT', words: 'Is maith le mo mháthair', fixed: null },
  { section: '10.2.7', text: 'Is fuath leis an bhfear.', rule: 'WEAKNOSUBJECT', words: 'Is fuath leis an bhfear', fixed: null },
  // an indefinite noun and a genitive: no subject, not a missing lenition (Liam, 2026-12-27: this hint, no fix)
  { section: '10.2.7', text: 'Is fuath le bean capaill.', rule: 'WEAKNOSUBJECT', words: 'Is fuath le bean capaill', fixed: null, reviewed: true },
  { section: '10.2.7', text: 'Is fuath le fear capaill.', rule: 'WEAKNOSUBJECT', words: 'Is fuath le fear capaill', fixed: null, reviewed: true },
  // obair is a noun after cuid, and takes the genitive (the sentence is made up)
  { section: '1.5.1(a)', text: 'Tá a chuid obair déanta.', rule: 'WEAKGENITIVE', words: 'chuid obair', fixed: null },
  // a short object pronoun after a prepositional pronoun or time adverb (a hint: usage, not CO17)
  { section: 'usage', text: 'An dtabharfaidh tú é dúinn?', rule: 'WEAKPRONOUNORDER', words: 'dtabharfaidh tú é dúinn', fixed: 'An dtabharfaidh tú dúinn é?' },
  { section: 'usage', text: 'Déan é anois.', rule: 'WEAKPRONOUNORDER', words: 'Déan é anois', fixed: 'Déan anois é.' },
  { section: '7.2.1', text: 'B\'é Seán é.', rule: 'WEAKCOPULAB', words: 'B\'é', fixed: 'Ba é Seán é.' },
  { section: '7.2.1', text: 'B\'iad na daoine iad.', rule: 'WEAKCOPULAB', words: 'B\'iad', fixed: 'Ba iad na daoine iad.' },
  { section: '7.2.1', text: 'B\'ann a tharla sé.', rule: 'WEAKCOPULAB', words: 'B\'ann', fixed: 'Ba ann a tharla sé.' },
  { section: '6.1.1(f)', text: 'Ba ghá dóibh dréimire níos fearr a fáil.', rule: 'SEIMHIU', words: 'níos fearr a fáil', fixed: 'Ba ghá dóibh dréimire níos fearr a fháil.' },
  { section: '7.3.4', text: 'Murar comhalta cláraithe é, ní raibh aon seans aige.', rule: 'SEIMHIU', words: 'Murar comhalta', fixed: 'Murar chomhalta cláraithe é, ní raibh aon seans aige.' },
  { section: '7.3.5', text: "Dá b'fhear saibhir é, thabharfadh sé síntiús.", rule: 'URU', words: "Dá b'fhear", fixed: "Dá mb'fhear saibhir é, thabharfadh sé síntiús." },
  { section: '8.6.3', text: "Rinne sé d'aon gnó é.", rule: 'SEIMHIU', words: "d'aon gnó", fixed: "Rinne sé d'aon ghnó é." },
  { section: '10.2.8', text: 'Deir sé go fuil na leabhair léite aige.', rule: 'URU', words: 'go fuil', fixed: 'Deir sé go bhfuil na leabhair léite aige.' },
  { section: '10.6.5', text: 'Cá fios dom?', rule: 'URU', words: 'Cá fios', fixed: 'Cá bhfios dom?' },
  { section: '10.11.1', text: 'Cliceáil faoi dó ar na híomhánna.', rule: 'SEIMHIU', words: 'faoi dó', fixed: 'Cliceáil faoi dhó ar na híomhánna.' },
  { section: '10.14.1', text: 'Níl a fios agam.', rule: 'SEIMHIU', words: 'a fios agam', fixed: null },
  { section: '10.12.3', text: 'Fuair sí bus a aon déag.', rule: 'PREFIXH', words: 'a aon déag', fixed: null },
  // the singular after a multiple of ten (9.3.9(a)); a fraction's plural ordinal denominator is allowed (see clean)
  { section: '9.3.9(a)', text: 'Tá caoga cístí milse ann.', rule: 'UATHA', words: 'caoga cístí', fixed: null },
  // sé at the start of a clause before a noun is the number, so the noun's missing lenition is reported
  { section: '9.3.3', text: 'Sé bairille a bhí ann.', rule: 'SEIMHIU', words: 'Sé bairille', fixed: 'Sé bhairille a bhí ann.' },
  // a weak genitive plural takes a singular adjective, as before, except after beirt (see clean)
  { section: '4.2.5', text: 'Tá cumas na bhfear óga níos airde.', rule: 'UATHA', words: 'bhfear óga', fixed: null },
  // ag + a feminine verbal noun in -irt: the genitive is not lenited, as before (beirt is not a verbal noun)
  { section: '10.2.7(h)', text: 'Tá sé ag baint mhóna.', rule: 'NISEIMHIU', words: 'ag baint mhóna', fixed: 'Tá sé ag baint móna.' },
  // a before a verbal noun in -ú is still the particle, so lenition is required (only an adjective-tagged ordinal makes it the possessive)
  { section: '10.2.1', text: 'Moladh do na heolaithe spóir beacán a bailiú.', rule: 'SEIMHIU', words: 'a bailiú', fixed: 'Moladh do na heolaithe spóir beacán a bhailiú.' },
  // the ordinal céad after a number but no article, as before
  { section: '10.2.1', text: 'Bhí an chéad cruinniú ann.', rule: 'SEIMHIU', words: 'chéad cruinniú', fixed: 'Bhí an chéad chruinniú ann.' },
  // dosaen + a noun with no genitive plural of the same spelling: still reported; an ordinary plural after a figure, as before
  { section: '9.3.9', text: 'Bhí dosaen ubh ann.', rule: 'GENITIVE', words: 'dosaen ubh', fixed: null },
  { section: '9.3.12', text: 'Tá 5 cathaoireacha ann.', rule: 'UATHA', words: '5 cathaoireacha', fixed: null },
  // seisean after a noun with no possessive, as before; eo and iúd after is (8.6.2); ní + iúd needs h; faoi a outside a question
  { section: '8.2.5', text: 'Chonaic mé an fear seisean.', rule: 'BACHOIR', words: 'fear seisean', fixed: 'Chonaic mé an fear eisean.' },
  { section: '8.6.2', text: 'Is iúd é.', rule: 'BACHOIR', words: 'Is iúd', fixed: 'Siúd é.' },
  { section: '8.6.2', text: 'Is eo é.', rule: 'BACHOIR', words: 'Is eo', fixed: 'Seo é.' },
  { section: '10.13.2', text: 'Ní iúd é.', rule: 'PREFIXH', words: 'Ní iúd', fixed: 'Ní hiúd é.' },
  { section: '8.3.8', text: 'Cuireann sí a neart faoi a coim.', rule: 'BACHOIR', words: 'faoi a', fixed: 'Cuireann sí a neart faoina coim.' },
  // an emphatic form is tagged as its noun, so the mutation rules apply to it; a known word is not split (daoine)
  { section: '8.3.1', text: 'Chaill siad ár páircne.', rule: 'URU', words: 'ár páircne', fixed: 'Chaill siad ár bpáircne.' },
  { section: '9.4.3', text: 'Níl a fhios agam cé mhéad daoine a bhí ann.', rule: 'UATHA', words: 'cé mhéad daoine', fixed: null },
  // na + a singular noun, as before; the place name Garraithe Náisiúnta na Lus is the exception
  { section: '1.6', text: 'Chonaic mé na lus.', rule: 'BACHOIR', words: 'na lus', fixed: 'Chonaic mé an lus.' },
  // the adjective after a number is still lenited after an ordinary noun (9.3.3)
  { section: '9.3.3', text: 'Bhí seacht leabhar móra ann.', rule: 'SEIMHIU', words: 'seacht leabhar móra', fixed: 'Bhí seacht leabhar mhóra ann.' },
  // an + a lenited personal number, not after a noun (nominative)
  { section: '9.4.2(b)', text: 'Chonaic mé an cheathrar.', rule: 'NISEIMHIU', words: 'an cheathrar', fixed: 'Chonaic mé an ceathrar.' },
  // t before a masculine noun in s, in the nominative (it belongs to the genitive and to
  // the dative of Córas an tSéimhithe)
  { section: '1.2, 1.7.4', text: 'Tá an tsalann ar an mbord.', rule: 'NITEE', words: 'tsalann', fixed: 'Tá an salann ar an mbord.' },
  { section: '1.2, 1.7.4', text: 'Tá an tSeapánach anseo.', rule: 'NITEE', words: 'tSeapánach', fixed: 'Tá an Seapánach anseo.' },
  // fairis an takes the dative like leis an
  { section: '1.3.5, 1.4.1', text: 'Rinne sé fairis an fear é.', rule: 'URU', words: 'fairis an fear', fixed: 'Rinne sé fairis an bhfear é.' },
  // Óman, a country name without the article
  { section: '1.1.5(i)', text: 'Tá sé san Óman.', rule: 'BADART', words: 'san Óman', fixed: 'Tá sé in Óman.' },
  // Oman, which CO17 spells Óman
  { section: '1.1.5(i)', text: 'Tá sé in Oman.', rule: 'CAIGHDEAN', words: 'Oman', fixed: 'Tá sé in Óman.' },
  { section: '1.1.5(i)', text: 'Chuaigh mé go hOman.', rule: 'CAIGHDEAN', words: 'hOman', fixed: 'Chuaigh mé go hÓman.' },
  // á + verbal noun with a pronoun object, unless the pronoun is the object of a verbal noun after it
  { section: '11.3.1(b)', text: 'Bhí sé ag moladh í.', rule: 'BACHOIR', words: 'ag moladh í', fixed: null },
  // nach before the autonomous past (nár craoladh); an eclipsed form is the past habitual
  { section: '11.6.2(a)', text: 'Sin é an stáisiún nach craoladh an clár.', rule: 'BACHOIR', words: 'nach craoladh', fixed: 'Sin é an stáisiún nár craoladh an clár.' },
  // the dependent form after fáth, which the interjected clause exception leaves alone
  { section: '11.3.1(h)', text: 'Cén fáth a chuaigh siad ann?', rule: 'BACHOIR', words: 'a chuaigh', fixed: 'Cén fáth a ndeachaigh siad ann?' },
  // irregular verbs: the particle and the verb are corrected together
  { section: '5.4', text: 'Níor téigh sé.', rule: 'BACHOIR', words: 'Níor téigh', fixed: 'Ní dheachaigh sé.' },
  { section: '5.4', text: 'Ar téigh tú?', rule: 'BACHOIR', words: 'Ar téigh', fixed: 'An ndeachaigh tú?' },
  { section: '5.4', text: 'Ar dhéan tú é?', rule: 'BACHOIR', words: 'Ar dhéan', fixed: 'An ndearna tú é?' },
  { section: '5.4', text: 'Ar feic tú é?', rule: 'BACHOIR', words: 'Ar feic', fixed: 'An bhfaca tú é?' },
  { section: '5.4', text: 'Ar fhaigh tú é?', rule: 'BACHOIR', words: 'Ar fhaigh', fixed: 'An bhfuair tú é?' },
  { section: '5.4', text: 'Ar thabhair tú é?', rule: 'BACHOIR', words: 'Ar thabhair', fixed: 'Ar thug tú é?' },
  { section: '5.4', text: 'Níor bí sé é.', rule: 'BACHOIR', words: 'Níor bí', fixed: 'Ní raibh sé é.' },
  { section: '5.4', text: 'Níor dhéan sé é.', rule: 'BACHOIR', words: 'Níor dhéan', fixed: 'Ní dhearna sé é.' },
  { section: '5.4', text: 'Níor abair sé é.', rule: 'BACHOIR', words: 'Níor abair', fixed: 'Ní dúirt sé é.' },
  { section: '5.4', text: 'Níor tar sé.', rule: 'BACHOIR', words: 'Níor tar', fixed: 'Níor tháinig sé.' },
  { section: '5.4', text: 'Níor beir sé air.', rule: 'BACHOIR', words: 'Níor beir', fixed: 'Níor rug sé air.' },
  { section: '5.4', text: 'Ar chlois tú é?', rule: 'BACHOIR', words: 'Ar chlois', fixed: 'Ar chuala tú é?' },
  { section: '5.4', text: 'Ar abair tú é?', rule: 'BACHOIR', words: 'Ar abair', fixed: 'An ndúirt tú é?' },
  { section: '5.4', text: 'An théigh tú?', rule: 'BACHOIR', words: 'An théigh', fixed: 'An ndeachaigh tú?' },
  { section: '5.4', text: 'Ní théigh sé.', rule: 'BACHOIR', words: 'Ní théigh', fixed: 'Ní dheachaigh sé.' },
  { section: '5.4', text: 'Ar théigh tú?', rule: 'WEAKTEIGH', words: 'Ar théigh', fixed: 'An ndeachaigh tú?' },
  { section: '5.4', text: 'Níor théigh sé.', rule: 'WEAKTEIGH', words: 'Níor théigh', fixed: 'Ní dheachaigh sé.' },
  { section: '5.4', text: 'Níor chlois sé é.', rule: 'BACHOIR', words: 'Níor chlois', fixed: 'Níor chuala sé é.' },
  { section: '5.4', text: 'Dhéan mé é.', rule: 'BACHOIR', words: 'Dhéan mé', fixed: 'Rinne mé é.' },
  { section: '5.4', text: 'Tar mé abhaile.', rule: 'BACHOIR', words: 'Tar mé', fixed: 'Tháinig mé abhaile.' },
  { section: '5.4', text: 'Théigh mé abhaile.', rule: 'WEAKTEIGH', words: 'Théigh mé', fixed: 'Chuaigh mé abhaile.' },
  { section: '5.4', text: 'Déan mé é inné.', rule: 'BACHOIR', words: 'Déan mé é', fixed: 'Rinne mé é inné.' },
  { section: '5.4', text: 'Rinne sé é, ach dhéan mé é.', rule: 'BACHOIR', words: 'dhéan mé', fixed: 'Rinne sé é, ach rinne mé é.' },
  { section: '5.4', text: 'Chonaic mé é agus tar sé abhaile.', rule: 'BACHOIR', words: 'tar sé', fixed: 'Chonaic mé é agus tháinig sé abhaile.' },
  { section: '5.4', text: 'an chonaic tú mo mhadra?', rule: 'BACHOIR', words: 'an chonaic', fixed: 'an bhfaca tú mo mhadra?' },
  { section: '5.4', text: 'ar chonaic tú mo mhadra?', rule: 'BACHOIR', words: 'ar chonaic', fixed: 'an bhfaca tú mo mhadra?' },
  { section: '5.4', text: 'Ar bhfaca tú mo mhadra?', rule: 'BACHOIR', words: 'Ar bhfaca', fixed: 'An bhfaca tú mo mhadra?' },
  { section: '5.4', text: 'Níor chonaic mé é.', rule: 'BACHOIR', words: 'Níor chonaic', fixed: 'Ní fhaca mé é.' },
  { section: '5.4', text: 'Ní rinne sé é.', rule: 'BACHOIR', words: 'Ní rinne', fixed: 'Ní dhearna sé é.' },
  { section: '5.4', text: 'Dúirt sé gur chuaigh siad abhaile.', rule: 'BACHOIR', words: 'gur chuaigh', fixed: 'Dúirt sé go ndeachaigh siad abhaile.' },
  { section: '5.4', text: 'Cá bhí tú?', rule: 'BACHOIR', words: 'Cá bhí', fixed: 'Cá raibh tú?' },
  { section: '5.4', text: 'Ar fuair tú é?', rule: 'BACHOIR', words: 'Ar fuair', fixed: 'An bhfuair tú é?' },
  { section: '5.4', text: 'An gheobhaidh tú é?', rule: 'BACHOIR', words: 'An gheobhaidh', fixed: 'An bhfaighidh tú é?' },
  { section: '5.4', text: 'Ní gheobhaidh sé é.', rule: 'BACHOIR', words: 'Ní gheobhaidh', fixed: 'Ní bhfaighidh sé é.' },
  { section: '5.4', text: 'An tá tú ann?', rule: 'BACHOIR', words: 'An tá', fixed: 'An bhfuil tú ann?' },
  { section: '5.4', text: 'Ní táim ann.', rule: 'BACHOIR', words: 'Ní táim', fixed: 'Nílim ann.' },
  { section: '11.3.1(h)', text: 'Cén áit a chuir tú é?', rule: 'WEAKBACHOIRAR', words: 'a chuir', fixed: 'Cén áit ar chuir tú é?' },
  // Citizens Information: a noun after the article that depends on the noun before it, in the
  // nominative instead of the genitive (CO17 1.5.1, 1.5.2); a hint; its fix (the genitive) is tested in test/forms.test.ts
  { section: '1.5.1', text: "Tugtar an fhoirm seo don mháthair san ospidéal agus ba chóir é a chomhlánú agus thabhairt ar ais d'fhoireann an ospidéal sula scaoiltear amach í.", rule: 'WEAKGENITIVE', words: 'an ospidéal', fixed: null },
  // the clause only: the sentence's other flag (NIDEE: words are missing before d'fheithicil) is
  // not this rule's. After bí, which takes no object (clárú an athraithe)
  { section: '1.5.1', text: "go dtí go mbeidh clárú an athrú úinéireachta imithe tríd.", rule: 'WEAKGENITIVE', words: 'an athrú', fixed: null },
  { section: '1.5.1', text: "Cruthófar é seo trí chónaí inríofa a bheith orthu in Éirinn ar feadh 3 bliana as na 4 bliana roimh bhreith an leanbh.", rule: 'WEAKGENITIVE', words: 'an leanbh', fixed: null },
  { section: '1.5.1', text: "Ní gá go bhfuil na páistí i dteideal an chuid eile.", rule: 'WEAKGENITIVE', words: 'an chuid', fixed: null },
  { section: '1.5.1', text: "Déanfar scrúdú ar do charr chun a chinntiú go bhfuil tú ag íoc an Cháin chláraithe feithiclí ceart.", rule: 'WEAKGENITIVE', words: 'an Cháin', fixed: null },
  { section: '1.5.1', text: "Má rinne tú go leor ranníocaíochtaí ÁSPC i rith do bhlianta oibre, ag aois 66 d'fhéadfá a bheith i dteideal an Pinsean Stáit (ranníocach) a fháil.", rule: 'WEAKGENITIVE', words: 'an Pinsean', fixed: null },
  // Citizens Information, Coimisinéir Teanga: a noun spelt like its genitive, without the first letter
  // the genitive takes after an (CO17 10.9.1, Tábla 1F: an fhostaí) or the article na (na méide)
  { section: '1.5.1', text: "Íocaíocht chnapshuime bunaithe ar phá an fostaí is ea an íocaíocht reachtúil iomarcaíochta.", rule: 'WEAKGENITIVE', words: 'an fostaí', fixed: null },
  { section: '1.5.1', text: "Chun an méid sin a mheas, ba ghá féachaint ar an dualgas a bhí leagtha ar an Roinn de thoradh an méid a bhí daingnithe ina scéim teanga.", rule: 'WEAKGENITIVE', words: 'an méid', fixed: null },
  // Coimisinéir Teanga: fáisceadh as the verbal noun, which FGB gives as = fáscadh (FGB fáisc: vn.
  // fáscadh); it was read as a past verb and asked for d'. The part after brúscar, which has a flag
  // of its own (the sentence: Is féidir trealamh mór a úsáid le brúscar a fháisceadh agus ...)
  { section: 'FGB', text: 'a fháisceadh agus mar sin a thoirt a laghdú.', rule: 'CAIGHDEAN', words: 'a fháisceadh', fixed: 'a fháscadh agus mar sin a thoirt a laghdú.' },
  // made up: the same after á (his, her, their)
  { section: 'FGB', text: 'Bhí sé á fháisceadh.', rule: 'CAIGHDEAN', words: 'á fháisceadh', fixed: 'Bhí sé á fháscadh.' },
  { section: 'FGB', text: 'Bhí sí á fáisceadh.', rule: 'CAIGHDEAN', words: 'á fáisceadh', fixed: 'Bhí sí á fáscadh.' },
  { section: 'FGB', text: 'Bhí siad á bhfáisceadh.', rule: 'CAIGHDEAN', words: 'á bhfáisceadh', fixed: 'Bhí siad á bhfáscadh.' },
  // Gaois (Acts): the indirect ar after uair, where CO17 11.2.1(d) has the direct relative; the part of
  // the sentence around it (the sentence has ón uair a thosaigh before it, and another flag)
  { section: '11.2.1(d)', text: "nó ón uair ar déileáladh leis, de bhua fheidhmiú an ailt seo roimhe sin, mar dhuine a thosaigh á seoladh", rule: 'BACHOIR', words: 'uair ar', fixed: "nó ón uair a déileáladh leis, de bhua fheidhmiú an ailt seo roimhe sin, mar dhuine a thosaigh á seoladh" },
  // made up, from the CO17 11.2.1(d) examples
  { section: '11.2.1(d)', text: "An cuimhin leat an uair ar chuamar go dtí an Spáinn?", rule: 'BACHOIR', words: 'uair ar', fixed: "An cuimhin leat an uair a chuamar go dtí an Spáinn?" },
  { section: '11.2.1(d)', text: "An cuimhin leat an uair ar thit an crann?", rule: 'BACHOIR', words: 'uair ar', fixed: "An cuimhin leat an uair a thit an crann?" },
  { section: '11.2.1(d)', text: "Inseoidh mé an scéal duit nuair ar tháinig sé.", rule: 'BACHOIR', words: 'nuair ar', fixed: "Inseoidh mé an scéal duit nuair a tháinig sé." },
  { section: '11.2.1(d)', text: "Nuair ar tháinig sé abhaile, bhí sé tuirseach.", rule: 'BACHOIR', words: 'Nuair ar', fixed: "Nuair a tháinig sé abhaile, bhí sé tuirseach." },
  // Citizens Information: the object before a + a verbal noun is nominative after a noun too (CO17 3.3.2(a))
  { section: '3.3.2(a)', text: 'Má tá an praghas níos lú, tá tú fós faoi dhliteanas an easnamh a aisíoc.', rule: 'PREFIXT', words: 'an easnamh', fixed: 'Má tá an praghas níos lú, tá tú fós faoi dhliteanas an t-easnamh a aisíoc.' },
  // Citizens Information: the prefix t written without its hyphen before a lowercase vowel (CO17 1.1.4)
  { section: '1.1.4', text: 'Tabhair faoi deara nach dtugann an táireamhán iomarcaíochta ar líne aon teidlíocht maidir le méid na hiomarcaíochta reachtúla.', rule: 'CAIGHDEAN', words: 'táireamhán', fixed: 'Tabhair faoi deara nach dtugann an t-áireamhán iomarcaíochta ar líne aon teidlíocht maidir le méid na hiomarcaíochta reachtúla.', reviewed: true },
  // Citizens Information: a plural after dhá to sé, which take the singular (reported as missing lenition before)
  { section: '9.3.1(h)', text: "Déanann an tAcht um Eagrú Ama Oibre 1997 foráil do bhunshaoire íoctha de cheithre seachtainí in aghaidh na bliana, ach d'fhéadfadh cearta breise a bheith i gconradh an fhostaí.", rule: 'UATHA', words: 'cheithre seachtainí', fixed: null },
  { section: '9.3.1(h)', text: 'Caithfidh tú an achainí a fhíorú trí Mhionnscríbhinn, in éineacht le deimhnithe FITNESS sínithe ag 6 ball den ghairm dlí agus ag sé Ceannairí den phobal gnó áitiúil.', rule: 'UATHA', words: 'sé Ceannairí', fixed: null },
  // Citizens Information and Gaois: a nominative noun after the noun it depends on (a hint; no fix offered)
  { section: '1.5.1(a)', text: 'Íocann an Stát an naíonra nó an tseirbhís cúram lae as na huaireanta COLÓ sin trí mheán táille caipitíochta.', rule: 'WEAKGENITIVE', words: 'tseirbhís cúram', fixed: null },
  { section: '1.5.1(a)', text: 'Má roghnaíonn tú teach altranais príobháideach, íocfaidh tú an ranníocaíocht chuig an soláthraí teach altranais gach seachtain agus íocfaidh an Stát an t-iarmhéid ar do shon.', rule: 'WEAKGENITIVE', words: 'soláthraí teach', fixed: null },
  { section: '1.5.1(a)', text: 'Beidh táille sa bhreis ar shearmanas pháirtnéireacht shibhialta a reáchtáiltear i suíomh seachas oifig an Chláraitheora.', rule: 'WEAKGENITIVE', words: 'shearmanas pháirtnéireacht', fixed: null },
  { section: '1.5.1(a)', text: 'Teorainn a chur le méid faoiseamh áirithe a mbaineann pearsana aonair áirithe a thuilleann mór-ioncam leas astu.', rule: 'WEAKGENITIVE', words: 'méid faoiseamh', fixed: null },
  { section: '1.5.1(a)', text: 'Oibreacha a dhéanann difear do shainghné déanmhas cosanta nó déanmhas cosanta beartaithe.', rule: 'WEAKGENITIVE', words: 'shainghné déanmhas', fixed: null },
  // a masculine genitive plural after na, but not a nominative
  { section: '2.1.3(b)', text: 'Tá na neach anseo.', rule: 'NOGENITIVE', words: 'Tá na neach', fixed: null },
  // a hyphen after fo- that 2.1.7(d) does not call for: the fix keeps the prefix
  { section: '2.1.7(d)', text: 'Bhí fo-ráiteas ann.', rule: 'CAIGHDEAN', words: 'fo-ráiteas', fixed: 'Bhí foráiteas ann.' },
  // the autonomous form takes the object pronoun, and the rule still sees it before sé
  { section: '5.1.7', text: 'Rinneadh sé inné.', rule: 'BACHOIR', words: 'Rinneadh sé', fixed: 'Rinneadh é inné.' },
  // ag + verbal noun + pronoun, still read as a noun after the verb-before-pronoun tagging
  { section: '5.5', text: 'Bhí sé ag moladh mé.', rule: 'BACHOIR', words: 'ag moladh mé', fixed: null },
  // a doubled direction outside a compass point (Tábla 6C)
  { section: 'Tábla 6C', text: 'Chuaigh sé siar siar.', rule: 'DUBAILTE', words: 'siar siar', fixed: 'Chuaigh sé siar.' },
  // the genitive after tar éis / le linn when no verbal noun follows the noun in its clause (3.3.2(a))
  { section: '3.3.2(a)', text: 'Tháinig sé abhaile tar éis an cruinniú, agus é ag iarraidh dul a chodladh.', rule: 'SEIMHIU', words: 'an cruinniú', fixed: 'Tháinig sé abhaile tar éis an chruinniú, agus é ag iarraidh dul a chodladh.' },
  { section: '3.3.2(a)', text: 'Bhí sé ag caint le linn an cluiche a bhí ar siúl.', rule: 'SEIMHIU', words: 'an cluiche', fixed: 'Bhí sé ag caint le linn an chluiche a bhí ar siúl.' },
  // a + verbal noun after a compound preposition that does not govern such a clause: the object
  // is the noun before it, and the noun after the preposition is still the genitive
  { section: '3.3.2(a)', text: 'Maoin de chuid an rialtas a aistriú.', rule: 'GENITIVE', words: 'de chuid an rialtas', fixed: null },
  // a lenited adjective that describes neither noun: lampa (masculine nominative) nor the feminine genitive
  { section: '4.2', text: 'Bhí lampa comharthaíochta cheadaithe ar an mbád.', rule: 'NISEIMHIU', words: 'cheadaithe', fixed: 'Bhí lampa comharthaíochta ceadaithe ar an mbád.' },
  // a subject pronoun after a noun, not a verb
  { section: '8.1', text: 'Chuaigh an fear agus sí go dtí an siopa.', rule: 'BACHOIR', words: 'agus sí', fixed: 'Chuaigh an fear agus í go dtí an siopa.' },
  // a hint: dá "if" with a tense other than the conditional, or dá = de/do + a (11.6.1(c))
  { section: '11.6.1(c)', text: 'Dá ndéanann sé é, beidh áthas orm.', rule: 'WEAKBACHOIRMA', words: 'Dá ndéanann', fixed: 'Má dhéanann sé é, beidh áthas orm.' },
  // a hint: gurab is the present subjunctive of the copula (7.4), but in a statement it is gurb
  // (made up; the pre-standard indicative use is in Gaois Acts before 1950)
  { section: '7.4', text: 'Deir sé gurab é an fear é.', rule: 'WEAKGURAB', words: 'gurab', fixed: 'Deir sé gurb é an fear é.' },
  // rataí is a missing fada (rátaí); tuige keeps its hint but offers no fix (Citizens Information, 2026-12-21 triage)
  { section: 'n/a', text: 'Rataí Tá na seirbhísí ó Bhiúró Ombudsman na Seirbhísí Airgeadais saor in aisce.', rule: 'MICHEART', words: 'Rataí', fixed: 'Rátaí Tá na seirbhísí ó Bhiúró Ombudsman na Seirbhísí Airgeadais saor in aisce.' },
  { section: 'n/a', text: 'Ba cheart duit breathnú siar ar do chás go bhfeicfidh tú cén fáth nár éirigh leis agus machnamh ar tuige a gceapann tú go n-éireoidh leis i gcúirt eile.', rule: 'IONADAITUIGE', words: 'tuige', fixed: null },
  // an old dative outside its set phrase
  { section: '2.3.3(b)', text: 'Bhí gealaigh ann.', rule: 'NODATIVE', words: 'gealaigh', fixed: null },
  // the special plural after a number (CO17 9.3.2); the ocht rule lacked </N> and never fired
  { section: '9.3.2', text: 'Bhí ocht n-orlach ann.', rule: 'BACHOIR', words: 'ocht n-orlach', fixed: 'Bhí ocht n-orlaí ann.' },
  // Book examples with a mutation taken out (test/caighdean/variants.tsv): a root form after gur or
  // nár is a past tense without its lenition (it was BACHOIR{go} / BACHOIR{nach}, whose fix gave
  // go tuig, nach pós)
  { section: '10.4.2', text: 'Sílim gur tuig sé mé.', rule: 'SEIMHIU', words: 'gur tuig', fixed: 'Sílim gur thuig sé mé.' },
  { section: '10.4.2', text: 'Nár pós sé riamh?', rule: 'SEIMHIU', words: 'Nár pós', fixed: 'Nár phós sé riamh?' },
  // dearna with sé tagged as the number six (it was SEIMHIU on the adjective)
  { section: '8.2.4', text: 'An dearna sé an dinnéar?', rule: 'URU', words: 'An dearna sé', fixed: 'An ndearna sé an dinnéar?' },
  { section: 'Tábla 5R', text: 'ní dearna sé', rule: 'SEIMHIU', words: 'ní dearna sé', fixed: 'ní dhearna sé' },
  // na (genitive feminine) + aon: h, not "an" (it was BACHOIR{an})
  { section: '9.3.7', text: 'costas na aon fhuinneoige amháin', rule: 'PREFIXH', words: 'na aon fhuinneoige', fixed: 'costas na haon fhuinneoige amháin' },
  // A unit of several words (comhshuite): the fix mutates its first word (it changed the last:
  // Átha gCliath, chun gcinn)
  { section: '3.3.11', text: 'Tá an-chuid foirgnimh cháiliúla i Baile Átha Cliath.', rule: 'URU', words: 'i Baile Átha Cliath', fixed: 'Tá an-chuid foirgnimh cháiliúla i mBaile Átha Cliath.' },
  { section: '3.3.1', text: 'luas ár dul chun cinn', rule: 'URU', words: 'ár dul chun cinn', fixed: 'luas ár ndul chun cinn' },
  // méad after cá, cé, dá: lenition (it was CAIGHDEAN{méid, mhéid})
  { section: '11.9', text: 'Cá méad leabhar atá agat?', rule: 'SEIMHIU', words: 'Cá méad', fixed: 'Cá mhéad leabhar atá agat?' },
  { section: '4.8.3', text: 'dá méad airgead a bhí aici', rule: 'SEIMHIU', words: 'dá méad', fixed: 'dá mhéad airgead a bhí aici' },
  // Unmutated forms of irregular verbs: the mutated form (they were the rare nouns cuail, feac, cuach)
  { section: 'Tábla 5Q', text: 'cuala mé', rule: 'CAIGHDEAN', words: 'cuala', fixed: 'chuala mé' },
  { section: 'Tábla 5T', text: 'go feice tú', rule: 'CAIGHDEAN', words: 'feice', fixed: 'go bhfeice tú' },
  { section: 'Tábla 5X', text: 'cuaigh mé', rule: 'CAIGHDEAN', words: 'cuaigh', fixed: 'chuaigh mé' },
  // muna is the non-standard spelling of mura (FGB: muna, ~b = mura, -b): only muna is flagged,
  // not the eclipsis after it
  { section: '5.1.5', text: 'muna bhfuil sé ann', rule: 'CAIGHDEAN', words: 'muna', fixed: 'mura bhfuil sé ann' },
  // a feminine noun after a preposition and the article takes the dative rule, not the
  // nominative one (leis an bhféile, leis an mbunscoil); the message offers no single fix
  { section: '1.4', text: 'chomh leathan leis an farraige', rule: 'URU', words: 'leis an farraige', fixed: 'chomh leathan leis an bhfarraige' },
  // the object of an autonomous verb is thú (the book's sentence with tú for thú)
  { section: '8.2.2', text: 'An é sin an áit ar rugadh tú?', rule: 'BACHOIR', words: 'rugadh tú', fixed: 'An é sin an áit ar rugadh thú?' },
  // fail for fáil after ar is reported as such, not as a missing lenition (the rule's own example)
  { section: 'FGB fáil', text: 'Tá treoirlínte mionsonraithe curtha ar fail ag an gCoimisiún.', rule: 'IONADAI', words: 'ar fail', fixed: 'Tá treoirlínte mionsonraithe curtha ar fáil ag an gCoimisiún.' },
  // the second part of a compound is lenited after a first part the word list shows in lenited
  // compounds (Citizens Information sentences)
  { section: '10.2.12', text: 'Is forbhreathnú é seo a leanas ar na príomhforálacha den dlí a bhaineann leis na caighdeáin sin.', rule: 'COMHSEIMHIU', words: 'príomhforálacha', fixed: 'Is forbhreathnú é seo a leanas ar na príomhfhorálacha den dlí a bhaineann leis na caighdeáin sin.' },
  // the second of two prefixes is lenited as any root is (made up)
  { section: '2.1.7(c)', text: 'Labhair iar-príomhoide liom.', rule: 'COMHSEIMHIU', words: 'iar-príomhoide', fixed: 'Labhair iar-phríomhoide liom.' },
  // a root left unlenited after a prefix that is not a word of its own (made up)
  { section: '2.1.7(c)', text: 'Bhí comh-ceolfhoireann ann.', rule: 'COMHSEIMHIU', words: 'comh-ceolfhoireann', fixed: 'Bhí comh-cheolfhoireann ann.' },
  { section: '10.2.12', text: 'Cheannaigh mé seancárta.', rule: 'COMHSEIMHIU', words: 'seancárta', fixed: 'Cheannaigh mé seanchárta.' },
  { section: '2.1.7(e)', text: 'Tá an sean-Cárta agam.', rule: 'COMHSEIMHIU', words: 'sean-Cárta', fixed: 'Tá an sean-Chárta agam.' },
  { section: '10.2.12', text: "Is féidir le céile colscartha nó iar-páirtnéirí sibhialta iarratas a dhéanamh sa chúirt ar ordú cothabhála nó ar leagan d'ordú cothabhála tar éis don fhoraithne colscartha/díscaoilte a bheith deonta.", rule: 'COMHSEIMHIU', words: 'iar-páirtnéirí', fixed: "Is féidir le céile colscartha nó iar-pháirtnéirí sibhialta iarratas a dhéanamh sa chúirt ar ordú cothabhála nó ar leagan d'ordú cothabhála tar éis don fhoraithne colscartha/díscaoilte a bheith deonta." },
  // Sentence Bank and Tatoeba (small learner sets, 2026-12-21): the rules narrowed there still fire
  // on a doubled article and on a dative after a preposition and the article
  { section: '-', text: 'Seo an an bóthar ó dheas.', rule: 'DUBAILTE', words: 'an an', fixed: 'Seo an bóthar ó dheas.' }, // Irish Sentence Bank
  { section: '10.6.1(a)', text: 'Thit Peter i ngrá leis an cailín.', rule: 'URU', words: 'leis an cailín', fixed: 'Thit Peter i ngrá leis an gcailín.' }, // Tatoeba 3120370
];

// Correct sentences close to what the rules above (and our exceptions) are about,
// checked by hand when the rules were written: none of them may be flagged. The
// note says what each guards against.
const clean: { text: string; note: string; reviewed?: boolean }[] = [
  { text: 'Tharla sé le linn an cluiche a imirt.', note: 'nominative before a + verbal noun, though the genitive is spelt the same', reviewed: true },
  // Gaois: díreach before a preposition is the adverb (FGB díreach2, sense 2), not an adjective
  // to lenite after a number or a feminine noun
  { text: 'Ní foláir oibleagáid faoin alt seo a chomhlíonadh laistigh den tréimhse 5 lá díreach i ndiaidh an lae a dtagann sí i gceist.', note: 'díreach i ndiaidh: adverb, after a number in figures' },
  { text: 'Má thoilíonn siad go léir amhlaidh, beidh éifeacht leis an rogha díreach tar éis an toiliú is déanaí de na toilithe sin a thabhairt.', note: 'díreach tar éis: adverb, after a feminine noun' },
  // Citizens Information: a year in figures is not a count, so the plural after it stands
  { text: 'Rinne An tAcht um Chlárú Sibhialta 2004 athruithe ar chuid de na rialacha maidir le clárú breithe.', note: '2004 is the year of the Act' },
  // Citizens Information: a genitive after a noun takes no t- (CO17 10.9.1(a)); a + a verbal noun takes no d'
  { text: "Rialacha Cláraíonn an comhlacht a n-íocann tú cíos líne leo do rogha gan ' glaonna fuara ' a fháil ar Bhunachar Sonraí an Eolaire Náisiúnta.", note: 'an Eolaire: the genitive, which is spelt like the nominative' },
  { text: 'Féadfaidh tú leanúint le do chárta éagtha a úsáid fad a bhíonn athbhreithniú ar bun, a fhad agus a bhíonn baint agat sa phróiseas athbhreithnithe.', note: "a úsáid: a + verbal noun, not the relative with the past (a d'úsáid)" },
  // Gaois and Citizens Information: a lenited adjective whose lenition is correct but which the
  // general adjective rule (NISEIMHIU adj-lenition) reported
  { text: 'Iarratas ar shásamh i leith comhchónaitheora cháilithe atá i gcleithiúnas go heacnamaíoch.', note: 'after a word not in the dictionary: its gender is unknown' },
  { text: 'Tiocfaidh an Coinbhinsiún seo i bhfeidhm trí mhí tar éis a dhaingnithe thar ceann dhá Ard-Pháirtí Chonarthacha.', note: 'after a word not in the dictionary: its gender is unknown' },
  { text: 'Bhí sé riachtanach roimh 2007 go mbeadh an duine seo gaolmhar leat nó mar chleithiúnach agat, féach thíos.', note: 'mar lenites the adjective used as a noun (10.2.5(a))' },
  { text: 'Is é an t-aon cheart a bheidh agat ar shásamh ná sa chás go ndíoltar an carr le locht a chuirfeadh daoine a bheadh á tiomáint i gcontúirt.', note: 'aon lenites ceart, the noun (10.2.4(a))' },
  { text: 'Dualgas iniúchóirí mura bhfuil leabhair chuntais chuí á gcoimeád.', note: 'chuntais is the genitive noun, not the verb: chuí after it' },
  { text: 'Tá eolas maidir le gearán a dhéanamh maidir le seirbhísí sláinte agus cúraim shóisialta ag healthcomplaints.ie.', note: 'cúraim is the genitive of cúram, not a verb' },
  { text: 'Má theastaíonn comhairle dlí nó ghairmiúil eile uait, ba cheart duit dul i gcomhairle le duine a bhain na cáilíochtaí cearta amach.', note: 'adjective joined by nó to the genitive after a feminine noun (4.2)' },
  // Liam (2026-11-25). A compound with a prefix and a mutation reaches its root (pictiúrlann)
  // before the spelling rule for a long vowel before r + consonant (grammar/morph-ga.txt, end)
  { text: 'Chuaigh mé go dtí an tseanphictiúrlann.', note: 'an tseanphictiúrlann: t- and sean- + pictiúrlann, not a misspelling', reviewed: true },
  // A prefix keeps its hyphen before a capital (2.1.7(e)). Citizens Information: Liam (2026-11-25)
  { text: 'Sula ndéanfaidh tú iarratas chun do chárta atá as feidhm a athnuachan ar líne, cuimhnigh do shean-Chárta a bheith ar láimh agat.', note: 'shean-Chárta: prefix, hyphen, capital', reviewed: true },
  // Citizens Information: a lenited word after a comma, before a noun read only as a genitive, is
  // the noun (grammar/aonchiall-ga.in), here lenited by faoi before the comma
  { text: 'Féach ag dul ar scor ón obair le tuilleadh eolais faoi bheith ag obair ar scor, cháin ioncaim srl.', note: 'cháin ioncaim: the noun cáin and its genitive, lenited by faoi in the list' },
  // Citizens Information: a word that is a noun or a verb, before the article and a noun read only
  // as a genitive, is the noun with its genitive (grammar/aonchiall-ga.in)
  { text: 'Is í príomhaidhm na Comhairle ná cleachtadh an leighis agus an altranais tréidliachta a rialáil chun leasa an phobail.', note: 'ná cleachtadh an leighis: ná the conjunction, cleachtadh the noun' },
  { text: 'Sásaíonn saoránaigh an AE/an LEE agus náisiúnaigh na hEilvéise atá ag obair in Éirinn, an coinníoll gnáthchónaithe do shochar Linbh.', note: 'náisiúnaigh na hEilvéise: the plural noun and its genitive' },
  // Gaois
  { text: 'An Príomh-Bhord agus na boird réigiúnacha a dhíscaoileadh.', note: 'Príomh-Bhord: prefix, hyphen, capital (2.1.7(e))' },
  { text: 'Conarthaí áirithe a chaomhnú agus tagairtí don iar-Údarás a oiriúnú.', note: 'iar-Údarás: iar before a capital, hyphen optional (2.1.7 Nóta)' },
  { text: 'Is iad a bheidh sa Rúnaíocht Ard-Rúnaí, Leas-Ard-Rúnaí amháin nó níos mó agus foireann.', note: 'Leas-Ard-Rúnaí: two prefixes before a title (2.1.7(e), Nóta: an Leas-Phríomh-Aire)' },
  // Sentence Bank (ODbL) and Tatoeba (CC BY 2.0 FR), small learner sets (NOTICE.md), 2026-12-21: Liam's
  // verdict on the one flag each had; reviewed only where he confirmed the whole sentence
  { text: 'Cé leis an bia seo?', note: 'Tatoeba 871753: Cé leis (whose): an bia is the subject, not after the preposition (CLAOCHLU); Liam: correct', reviewed: true },
  { text: 'An saoránaigh Mheiriceá sibh?', note: 'Tatoeba 9965188: An is the copula question form, not the article (PREFIXTS); Liam: that flag is wrong' },
  { text: 'Is maith le Máire capaill.', note: 'Tatoeba 7705878: after a copula phrase with le and a name, capaill is the subject, not a genitive (WEAKSEIMHIUGEN); Liam, 2026-12-27: correct', reviewed: true },
  { text: 'Is maith le mo mháthair capaill.', note: 'Liam, 2026-12-27: correct, the same after a definite noun (WEAKSEIMHIUGEN)', reviewed: true },
  { text: 'Tá sé sé bliana d\'aois.', note: 'Irish Sentence Bank: the pronoun sé and the number sé (DUBAILTE); Liam: that flag is wrong' },
  { text: 'Caithfidh tú tú féin a réiteach don scrúdú.', note: 'Irish Sentence Bank: subject tú and reflexive tú féin (DUBAILTE); Liam: that flag is wrong' },
  { text: 'Fógrófar torthaí an chomórtais amárach.', note: 'Irish Sentence Bank: amárach is an adverb of time, not an adjective (GENITIVE); Liam: that flag is wrong' },
  { text: 'Is fuath le bean an tí an teach.', note: 'Liam, 2026-12-26: correct, the subject (an teach) follows the le phrase (WEAKNOSUBJECT)', reviewed: true },
  { text: 'Déantar an cháis seo ar fheirm.', note: 'Irish Sentence Bank: cáis (cheese), feminine nominative, not the genitive of cás (NOGENITIVE); Liam: that flag is wrong' },
  { text: 'Bhí gá le hoibrithe chun an talamh a ghlanadh agus na bairr a chur, a bhaint, agus a iompar.', note: 'Irish Sentence Bank: na bairr: the plural of barr (NOGENITIVE); Liam: that flag is wrong' },
  { text: 'Tá siad ag dul i líonmhaire ó bhliain go bliain.', note: 'Irish Sentence Bank: ag dul i líonmhaire, a fixed phrase (NOGENITIVE); Liam: that flag is wrong' },
  { text: 'Thit sí as a seasamh ar an tsráid.', note: 'Irish Sentence Bank: as + the possessive a (her) + verbal noun (SEIMHIU); Liam: that flag is wrong' },
  { text: 'Dhá chéad euro an duine sa tseachtain.', note: 'Irish Sentence Bank: Dhá chéad at the start of a sentence (NISEIMHIU); Liam: that flag is wrong' },
  { text: 'Tá sé chóir a bheith trí bliana d\'aois.', note: 'Irish Sentence Bank: chóir a bheith, nearly (FGB cóir 2) (NISEIMHIU); Liam: that flag is wrong' },
  { text: 'Baile ar mhó líon na gcanálacha ná líon na sráideanna.', note: 'Irish Sentence Bank: ar is the copula, which lenites mó (NISEIMHIU); Liam: that flag is wrong' },
  { text: 'Chuir sé a bhean chéile nua in aithne dúinn.', note: 'Irish Sentence Bank: nua qualifies bean chéile (NISEIMHIU); Liam: that flag is wrong' },
];

let engine: Gramadoir | undefined;
const complaints = (text: string) => {
  engine ??= new Gramadoir(loadData(path.join(root, 'data')), { fixSpelling: true });
  return analyse(text, engine.grammaticalErrors(foldForEngine(text))).views.filter((v) => !LEXICON_ONLY.has(v.rule));
};

describe('errors reported by the rules we added', () => {
  for (const c of cases) {
    it(`${c.text} (${c.section})`, { todo: c.reviewed ? undefined : NOT_REVIEWED }, () => {
      const views = complaints(c.text);
      assert.deepEqual(views.map((v) => `${v.rule} [${v.words}]`), [`${c.rule} [${c.words}]`]);
      const plan = firstFix(views[0], c.text);
      assert.equal(plan ? applyCorrection(c.text, plan.range, plan.word) : null, c.fixed);
    });
  }
});

// The reason shown with an error (grammar/reasons.tsv) and the section a case is filed under:
// 10.13.2 is matched by a reason citing 10.13.2 or 10.13; 10.6.4(a)(ii) by one citing 10.6.4(a).
// A mismatch is listed, not failed: a general reason (an t- before a masculine vowel, 10.9.1) is
// often right for a case filed under the specific section it came from (9.4.3(b), an t-ochtar).
// Read the list when assigning reasons; it found a case filed under the wrong section.
describe('the reasons shown and the sections cited', () => {
  it('cases whose reason cites another section', (t) => {
    const reasons: Record<string, { co17?: string }> = JSON.parse(fs.readFileSync(path.join(root, 'data', 'rules', 'reasons.json'), 'utf8'));
    const bare = (s: string) => s.replace(/^Tábla /, '').trim();
    const covers = (cited: string, section: string) => {
      const a = bare(cited), b = bare(section);
      return b === a || b.startsWith(a + '.') || b.startsWith(a + '(') || a.startsWith(b + '(');
    };
    const wrong: string[] = [];
    for (const c of cases) {
      const v = complaints(c.text)[0];
      if (!v?.reason || v.rule !== c.rule) continue;
      const cited = (reasons[v.reason]?.co17 ?? '').split(',');
      if (!cited.some((s) => covers(s, c.section))) wrong.push(`${c.text} (${c.section}): ${v.reason} cites ${cited.join(',')}`);
    }
    for (const w of wrong) t.diagnostic(w);
  });
});

describe('correct sentences near those rules are not flagged', () => {
  for (const c of clean) {
    it(`${c.text} (${c.note})`, { todo: c.reviewed ? undefined : NOT_REVIEWED }, () => {
      assert.deepEqual(complaints(c.text).map((v) => `${v.rule} [${v.words}]: ${v.msg}`), []);
    });
  }
});
