// Finds one-click fixes that go round in a circle: fix a note, fix the note that leaves, and the
// sentence is back where it was. Sentences are the nodes of a graph and the fixes offered (every
// button, not only the first) its edges; a depth-first search from each note looks for a sentence
// already on its path. In a loop at least one rule or fix is wrong, whichever form is right, so a
// loop can be reported without a language verdict.
//
// What it does not do: find loops in sentences it is not given, or follow a note far (NEAR) from the
// words just changed. No loops found does not mean the fixes are right.
//
// Each loop is one of:
//   first    pressing the first button every time goes round
//   choice   only if another button is chosen somewhere
//   endless  more than MAX_STEPS steps without coming back (a fix that keeps adding a word)
//
// Loops not fixed yet are listed in test/fix-cycles.known.tsv; test/fix-cycles.test.ts fails on any
// other in the sentences in the repository and the phrases of tools/phrases.ts.
//
// Usage: node tools/fix-cycles.ts [--sets gaois,elrc,phrases,...] [--show 2] [--jobs n] [--out cycles.tsv]
//        node tools/fix-cycles.ts --accept   rewrite the known list: drop loops that are gone, add new ones
//   --sets  those of tools/rule-baseline.ts, and phrases (default: all)
//   --show  examples per loop
// --accept reads only what is in the repository; a loop found in a local corpus is added to the list by
// hand, with a short phrase that shows it. Fix a new loop rather than accepting it where possible.
//   --out   every loop found: known or new, kind, steps, set, sentences
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { Gramadoir } from '../src/engine.ts';
import { loadData } from '../src/node-data.ts';
import { analyse, type CheckedError } from '../web/annotate.ts';
import { applyCorrection, firstFix, notePlans, planReplacement, type Plan } from '../web/corrections.ts';
import { foldForEngine } from '../web/fold.ts';
import { addFixes, Forms } from '../web/forms.ts';
import { phrases } from './phrases.ts';
import { inputs } from './rule-baseline.ts';

const self = fileURLToPath(import.meta.url);
const root = path.join(path.dirname(self), '..');
const readJson = (f: string) => JSON.parse(fs.readFileSync(path.join(root, 'data', f), 'utf8'));

const MAX_STEPS = 10;
/** Notes followed after a fix: those within this many characters of the words it changed. */
const NEAR = 15;
/** Sentences looked at from one note before giving up. */
const MAX_VISITS = 60;
/** Spelling suggestions followed per note. */
const MAX_SUGGESTIONS = 3;

export type Input = [set: string, sentence: string];
export interface Cycle {
  kind: 'first' | 'choice' | 'endless';
  /** "RULE old -> new" for each step, starting at the alphabetically first (a loop has no beginning). */
  steps: string[];
  set: string;
  /** The sentence the search started from. */
  from: string;
  /** The sentences of the loop, in order. */
  path: string[];
}
/** What identifies a loop in test/fix-cycles.known.tsv: its rules and the words they change. */
export const cycleKey = (c: Cycle) => c.steps.join(' | ');

interface Edge { to: string; rule: string; first: boolean; from: number; end: number }

/** The words that differ: "poiblí -> phoiblí"; "+an" and "-an" for a word put in or taken out. */
export function wordChange(a: string, b: string): string {
  const words = (t: string) => t.split(/\s+/).map((w) => w.replace(/^[("“‘]+(?=.)|(?<=.)[.,;:?!)"”]+$/g, ''));
  const x = words(a), y = words(b);
  while (x.length && y.length && x[0] === y[0]) { x.shift(); y.shift(); }
  while (x.length && y.length && x.at(-1) === y.at(-1)) { x.pop(); y.pop(); }
  return !x.length ? `+${y.join(' ')}` : !y.length ? `-${x.join(' ')}` : `${x.join(' ')} -> ${y.join(' ')}`;
}

/** A search over the fixes `edgesOf` gives for a sentence (separate from the checker, for the tests). */
export function searchFrom(set: string, s: string, edgesOf: (s: string) => Edge[]): { cycles: Cycle[]; gaveUp: number } {
  const found = new Map<string, Cycle>();
  let gaveUp = 0;
  const local = new Map<string, Edge[]>();
  const edges = (x: string) => { let e = local.get(x); if (!e) local.set(x, e = edgesOf(x)); return e; };
  const record = (path: { s: string; e: Edge }[], endless: boolean) => {
    const steps = path.map((p) => `${p.e.rule} ${wordChange(p.s, p.e.to)}`);
    const least = endless ? 0 : steps.indexOf([...steps].sort()[0]);
    const turn = <T>(xs: T[]) => [...xs.slice(least), ...xs.slice(0, least)];
    const c: Cycle = {
      kind: endless ? 'endless' : path.every((p) => p.e.first) ? 'first' : 'choice',
      // the steps of an endless path repeat themselves: name each once
      steps: endless ? [...new Set(steps)] : turn(steps), set, from: s, path: turn(path.map((p) => p.s)),
    };
    const old = found.get(cycleKey(c));
    if (!old || old.kind === 'choice' && c.kind === 'first') found.set(cycleKey(c), c);
  };
  for (const start of edges(s)) {
    const path = [{ s, e: start }];
    const done = new Set<string>();
    const follow = (e: Edge) => {
      const at = path.findIndex((p) => p.s === e.to);
      if (at >= 0) return record(path.slice(at), false);
      if (done.has(e.to)) return;
      done.add(e.to);
      if (path.length >= MAX_STEPS) return record(path, true);
      if (done.size > MAX_VISITS) { gaveUp++; return; }
      for (const next of edges(e.to)) {
        if (next.from > e.end + NEAR || next.end < e.from - NEAR) continue;
        path.push({ s: e.to, e: next });
        follow(next);
        path.pop();
      }
    };
    follow(start);
  }
  return { cycles: [...found.values()], gaveUp };
}

/** The checker's fixes for a sentence, as the page offers them. */
export function checkerEdges(): (s: string) => Edge[] {
  const gr = new Gramadoir(loadData(path.join(root, 'data')), { fixSpelling: false });
  const forms = new Forms(readJson('forms.json'));
  // Short sentences are kept: the phrases that differ in a mutation are each other's fixes.
  const seen = new Map<string, Edge[]>();
  return (s) => {
    const old = seen.get(s);
    if (old) return old;
    const edges = fixesOf(s);
    if (s.length < 60) seen.set(s, edges);
    return edges;
  };
  function fixesOf(s: string): Edge[] {
    const errs = gr.grammaticalErrors(foldForEngine(s)) as CheckedError[];
    if (!errs.length) return [];
    addFixes(errs, forms);
    const edges: Edge[] = [];
    for (const v of analyse(s, errs).views) {
      if (!v.range) continue;
      const range = v.range;
      const first = firstFix(v, s);
      const plans = [
        ...v.suggestions.slice(0, MAX_SUGGESTIONS).map((w) => planReplacement(s, range, w)),
        ...notePlans(v, s),
      ].filter((p): p is Plan => p !== null);
      for (const p of plans) {
        const to = applyCorrection(s, p.range, p.word);
        if (to === null) continue;
        edges.push({
          to, rule: v.rule, first: !!first && first.word === p.word && first.range.from === p.range.from,
          from: p.range.from, end: p.range.from + Array.from(p.word).length,
        });
      }
    }
    return edges;
  }
}

interface Result { cycles: Cycle[]; gaveUp: number }

/** Inputs handed to a thread together: neighbouring phrases share their fixes (checkerEdges). */
const BLOCK = 60;

/** Searches every input, on several threads. */
export async function findCycles(list: Input[], jobs = Math.max(1, Math.min(8, os.availableParallelism() >> 1))): Promise<Result> {
  const parts = await Promise.all(Array.from({ length: jobs }, (_, j) => new Promise<Result>((resolve, reject) => {
    const w = new Worker(self, { workerData: { fixCycles: list.filter((_, i) => Math.floor(i / BLOCK) % jobs === j) } });
    w.once('message', resolve);
    w.once('error', reject);
    w.once('exit', (code) => reject(new Error(`worker stopped (${code}) without a result`)));
  })));
  return { cycles: parts.flatMap((p) => p.cycles), gaveUp: parts.reduce((n, p) => n + p.gaveUp, 0) };
}

export const phraseInputs = (): Input[] => phrases(loadData(path.join(root, 'data')), readJson('forms.json')).map((p) => ['phrases', p]);

export const KNOWN_FILE = path.join(root, 'test', 'fix-cycles.known.tsv');
const KNOWN_HEADER = `# One-click fixes that go round in a circle and are not fixed yet (tools/fix-cycles.ts; --accept rewrites this).
# A row says only that the fixes contradict each other, not which form is right. The phrases are mostly
# made up from the word list (tools/phrases.ts) and are not examples of correct or incorrect Irish.
# rules and the words each changes<TAB>a sentence or phrase from which the loop is reached
`;
/** Loops not fixed yet: key -> a sentence that shows it. */
export function known(): Map<string, string> {
  if (!fs.existsSync(KNOWN_FILE)) return new Map();
  return new Map(fs.readFileSync(KNOWN_FILE, 'utf8').split(/\r?\n/).filter((l) => l && !l.startsWith('#'))
    .map((l) => l.split('\t') as [string, string]));
}

/** The sets kept in the repository (the others are local). */
const COMMITTED = new Set(['book', 'variants', 'examples']);
/** What the test and --accept search: the same on every machine. */
export const committedInputs = (): Input[] => [
  ...[...known().values()].map((s): Input => ['known', s]),
  ...inputs().filter(([set, s]) => COMMITTED.has(set) && !s.includes('\n')),
  ...phraseInputs(),
];

if (!isMainThread && workerData?.fixCycles) {
  const edgesOf = checkerEdges();
  const all: Result = { cycles: [], gaveUp: 0 };
  for (const [set, s] of workerData.fixCycles as Input[]) {
    const r = searchFrom(set, s, edgesOf);
    all.cycles.push(...r.cycles);
    all.gaveUp += r.gaveUp;
  }
  parentPort!.postMessage(all);
} else if (process.argv[1] && path.resolve(process.argv[1]) === self) {
  const args = process.argv.slice(2);
  const accept = args.includes('--accept');
  const opt = (n: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
  const sets = opt('--sets')?.split(',');
  const show = Number(opt('--show') ?? 2);
  const list = accept ? committedInputs() : [...inputs(), ...(!sets || sets.includes('phrases') ? phraseInputs() : [])]
    .filter(([set, s]) => (!sets || sets.includes(set)) && !s.includes('\n'));
  const { cycles, gaveUp } = await findCycles(list, opt('--jobs') ? Number(opt('--jobs')) : undefined);
  const listed = known();
  const groups = new Map<string, Cycle[]>();
  for (const c of cycles) groups.set(cycleKey(c), [...(groups.get(cycleKey(c)) ?? []), c]);
  const isNew = [...groups.keys()].filter((k) => !listed.has(k)).length;
  console.log(`${list.length} sentences: ${groups.size} different loops (${isNew} not in the known list), in ${new Set(cycles.map((c) => c.from)).size} sentences${gaveUp ? `; gave up on ${gaveUp} searches` : ''}`);
  for (const [key, cs] of [...groups].sort((a, b) => b[1].length - a[1].length)) {
    console.log(`${listed.has(key) ? 'known' : 'NEW'} ${cs[0].kind} x${cs.length}: ${key}`);
    for (const c of cs.slice(0, show)) console.log(`    [${c.set}] ${c.path.join(' => ')}`);
  }
  if (accept) {
    const shortest = (cs: Cycle[]) => cs.map((c) => c.from).sort((a, b) => a.length - b.length || (a < b ? -1 : 1))[0];
    const rows = [...groups].map(([key, cs]) => `${key}\t${shortest(cs)}`).sort();
    fs.writeFileSync(KNOWN_FILE, `${KNOWN_HEADER}${rows.join('\n')}\n`);
    console.log(`${path.relative(root, KNOWN_FILE)}: ${rows.length} loops (${isNew} added, ${[...listed.keys()].filter((k) => !groups.has(k)).length} gone)`);
  }
  const out = opt('--out');
  if (out) fs.writeFileSync(out, cycles.map((c) => [listed.has(cycleKey(c)) ? 'known' : 'new', c.kind, cycleKey(c), c.set, c.from, c.path.join(' => ')].join('\t')).join('\n') + '\n');
}
