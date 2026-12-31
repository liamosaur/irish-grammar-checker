// Performance check: the working tree against a baseline commit, on the same machine and the same
// text, so no timing depends on which machine it was recorded on. The baseline commit and the
// allowed slowdowns are in test/perf.json.
//
// Each round runs each side in its own process (so loading and the first check are cold), the two
// sides alternating; the best round of each is compared. What runs is what the site's worker does:
// the packed word list, chunking, the checker and the one-click fixes. The text is every fourth of
// the book's examples (test/caighdean/chNN.json, from the working tree for both sides), and for
// "long sentence" some of them run together without punctuation, where a backtracking rule shows.
//
// Times are this machine's; a phone is several times slower, so read the change, not the figure.
//
// tools/perf-phone.ts measures the same on a phone.
//
// Usage (from the repo root):
//   node tools/perf.ts                compare with the baseline; exit 1 if over budget
//   node tools/perf.ts --ref HEAD     compare with another commit (the cost of uncommitted changes)
//   node tools/perf.ts --rules        time each rule of grammar/rialacha-ga.in, slowest and most changed
//   node tools/perf.ts --accept       make HEAD the new baseline (commit first)
// Options: --rounds <n> (default 3).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';

export const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const configFile = path.join(root, 'test', 'perf.json');
export const config = JSON.parse(fs.readFileSync(configFile, 'utf8')) as { baseline: string; budget: Record<Metric, number> };

const METRICS = {
  load: ['load (parse data, build checker)', 'ms'],
  first: ['first check (rules compile)', 'ms'],
  check: ['checking, per 1000 sentences', 'ms'],
  long: ['long sentence (1500 words)', 'ms'],
  memory: ['memory after checking', 'MB'],
  size: ['data download (gzip)', 'KB'],
} as const;
type Metric = keyof typeof METRICS;
type Result = Record<Metric, number>;

// ---------------------------------------------------------------- one side

/** The book's examples, every fourth: enough to reach most rules, quick enough to run often. */
export function sentences(): string[] {
  const dir = path.join(root, 'test', 'caighdean');
  return fs.readdirSync(dir).filter((f) => /^ch\d+\.json$/.test(f)).sort()
    .flatMap((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) as { text: string }[])
    .map((e) => e.text).filter((_, i) => i % 4 === 0);
}

export const longSentence = (s: string[]): string => s.join(' ').replace(/[.?!]/g, '').split(/\s+/).slice(0, 1500).join(' ');

/** Imports the checker of the tree at `dir` and reads its data files (not yet parsed). */
async function side(dir: string) {
  const mod = (p: string) => import(pathToFileURL(path.join(dir, p)).href);
  const [{ Gramadoir }, { packWordList }, { chunkText }, { foldForEngine }, { addFixes, Forms }, { applyRules }] =
    await Promise.all(['src/engine.ts', 'src/lexicon.ts', 'web/chunk.ts', 'web/fold.ts', 'web/forms.ts', 'src/rules.ts'].map(mod));
  const read = (f: string) => fs.readFileSync(path.join(dir, 'data', f), 'utf8').replace(/\r\n/g, '\n');
  const j = (f: string) => JSON.parse(read(f));
  // as vite.config.ts writes web/generated/wordlist.json
  const files: Record<string, string> = {
    wordList: JSON.stringify(packWordList(j('lexicon.json'), j('bunamo-overlay.json'), j('lexicon-corrections.json'), j('eile.json'))),
  };
  for (const f of ['earraidi', 'pos', 'token', 'morph', 'grams', 'nocombo', 'messages', 'forms', 'verbal-nouns', 'verbal-nouns-extra',
    'rules/aonchiall', 'rules/comhshuite', 'rules/giorr', 'rules/rialacha', 'rules/unigram']) files[f] = read(`${f}.json`);

  /** As web/worker.ts loads. */
  const build = () => {
    const d = Object.fromEntries(Object.entries(files).map(([k, v]) => [k, JSON.parse(v)]));
    const forms = new Forms(d.forms);
    const engine = new Gramadoir({
      lexicon: d.wordList.lexicon, eile: d.wordList.eile, earraidi: d.earraidi, pos: d.pos, token: d.token, morph: d.morph,
      grams: d.grams, nocombo: d.nocombo, messages: d.messages,
      verbalNouns: [...d['verbal-nouns'], ...d['verbal-nouns-extra']], nouns: d.forms.n,
      rules: { aonchiall: d['rules/aonchiall'], comhshuite: d['rules/comhshuite'], giorr: d['rules/giorr'], rialacha: d['rules/rialacha'], unigram: d['rules/unigram'] },
    }, { fixSpelling: true, datives: 'marks' });
    return { engine, forms };
  };
  /** As web/worker.ts checks. */
  const check = ({ engine, forms }: ReturnType<typeof build>, text: string) => {
    const marked = chunkText(foldForEngine(text), 0).flatMap((c: { text: string }) => engine.grammaticalErrors(c.text));
    const errors = engine.settleDatives ? engine.settleDatives(marked) : marked; // an older tree has no settleDatives
    addFixes(errors, forms);
  };
  const size = () => Object.values(files).reduce((n, v) => n + gzipSync(v).length, 0) / 1024;
  return { build, check, size, applyRules, foldForEngine, lines: () => j('rules/lines.json').rialacha as number[] };
}

async function measure(dir: string): Promise<Result> {
  const s = await side(dir);
  const all = sentences();
  const time = (f: () => void) => { const t = performance.now(); f(); return performance.now() - t; };
  const gc = (globalThis as { gc?: () => void }).gc!;
  gc();
  const before = process.memoryUsage().heapUsed;
  let c!: ReturnType<typeof s.build>;
  const load = time(() => { c = s.build(); });
  const first = time(() => s.check(c, all.slice(0, 20).join('\n')));
  s.check(c, all.join('\n')); // warm up
  const text = all.join('\n');
  const check = (Math.min(time(() => s.check(c, text)), time(() => s.check(c, text))) / all.length) * 1000;
  const long = longSentence(all);
  const longTime = Math.min(...[0, 1, 2].map(() => time(() => s.check(c, long))));
  gc();
  const memory = (process.memoryUsage().heapUsed - before) / 2 ** 20;
  return { load, first, check, long: longTime, memory, size: s.size() };
}

// ---------------------------------------------------------------- per rule

/** Time spent in each compiled rule of rialacha over the text, keyed by its regex. */
async function ruleTimes(dir: string) {
  const s = await side(dir);
  const { engine } = s.build();
  // private members, read for measurement only
  const e = engine as any;
  const lines = s.lines();
  const all = sentences();
  const plain: string[] = e.getSentencesReal(s.foldForEngine([...all, longSentence(all)].join('\n')));
  const tagged = plain.map((p) => e.addTagsReal(p) as string);
  const rules = e.rialacha as { re: RegExp }[];
  let best: number[] = [];
  for (let round = 0; round < 3; round++) {
    const ms = rules.map(() => 0);
    for (let text of tagged) {
      for (let i = 0; i < rules.length; i++) {
        const t = performance.now();
        text = s.applyRules(text, [rules[i]]);
        ms[i] += performance.now() - t;
      }
    }
    best = round ? best.map((v, i) => Math.min(v, ms[i])) : ms;
  }
  return rules.map((r, i) => ({ key: r.re.source, line: lines[i], ms: best[i] }));
}

async function profile(base: string) {
  const [old, now] = [await ruleTimes(base), await ruleTimes(root)];
  // Rules are matched by their regex, so an edited rule shows as new.
  const before = new Map(old.map((r) => [r.key, r.ms]));
  const source = fs.readFileSync(path.join(root, 'grammar', 'rialacha-ga.in'), 'utf8').split(/\r?\n/);
  const show = (r: (typeof now)[number]) => {
    const was = before.get(r.key);
    console.log(`${r.ms.toFixed(1).padStart(8)} ms  ${(was === undefined ? 'new' : was.toFixed(1)).padStart(7)}  grammar/rialacha-ga.in:${r.line}  ${source[r.line - 1]?.trim().slice(0, 80)}`);
  };
  const total = (l: typeof now) => l.reduce((n, r) => n + r.ms, 0);
  console.log(`rialacha: ${now.length} rules, ${total(now).toFixed(0)} ms (baseline ${old.length} rules, ${total(old).toFixed(0)} ms)`);
  console.log('\nSlowest (now, baseline):');
  [...now].sort((a, b) => b.ms - a.ms).slice(0, 10).forEach(show);
  console.log('\nNew, edited or slower (more than 1 ms over the baseline):');
  const cost = (r: (typeof now)[number]) => r.ms - (before.get(r.key) ?? 0);
  [...now].filter((r) => cost(r) > 1).sort((a, b) => cost(b) - cost(a)).slice(0, 10).forEach(show);
}

// ---------------------------------------------------------------- main

const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();

/** The baseline commit's sources and data, extracted once per commit under the temp directory. */
export function checkout(ref: string): string {
  const sha = git('rev-parse', '--verify', `${ref}^{commit}`);
  const dir = path.join(os.tmpdir(), 'gramadoir-perf', sha);
  if (fs.existsSync(path.join(dir, '.extracted'))) return dir;
  fs.mkdirSync(dir, { recursive: true });
  git('archive', '--format=tar', `--output=${path.join(dir, 'tree.tar')}`, sha, 'package.json', 'tsconfig.json', 'vite.config.ts', 'src', 'web', 'data');
  execFileSync('tar', ['-xf', 'tree.tar'], { cwd: dir });
  fs.rmSync(path.join(dir, 'tree.tar'));
  fs.writeFileSync(path.join(dir, '.extracted'), '');
  return dir;
}

async function main() {
  const args = process.argv.slice(2);
  const opt = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };

  if (args.includes('--child')) {
    console.log(JSON.stringify(await measure(opt('--child')!)));
    return;
  }
  if (args.includes('--accept')) {
    if (git('status', '--porcelain', '--', 'src', 'web', 'data')) throw new Error('src/, web/ or data/ has uncommitted changes: commit first');
    config.baseline = git('rev-parse', 'HEAD');
    fs.writeFileSync(configFile, JSON.stringify(config, null, 2) + '\n');
    console.log(`baseline is now ${config.baseline}`);
    return;
  }
  const ref = opt('--ref') ?? config.baseline;
  const base = checkout(ref);
  if (args.includes('--rules')) return profile(base);

  const rounds = Number(opt('--rounds') ?? 3);
  const run = (dir: string): Result => JSON.parse(execFileSync(process.execPath,
    ['--expose-gc', fileURLToPath(import.meta.url), '--child', dir], { encoding: 'utf8', timeout: 300_000 }));
  const best = (a: Result | undefined, b: Result): Result =>
    a ? (Object.fromEntries(Object.entries(b).map(([k, v]) => [k, Math.min(v, a[k as Metric])])) as Result) : b;
  let old: Result | undefined, now: Result | undefined;
  for (let i = 0; i < rounds; i++) {
    process.stderr.write(`round ${i + 1}/${rounds}\r`);
    // alternate which goes first, so a machine that speeds up or slows down affects both alike
    for (const which of i % 2 ? ['now', 'old'] : ['old', 'now']) {
      if (which === 'old') old = best(old, run(base));
      else now = best(now, run(root));
    }
  }

  console.log(`baseline ${git('log', '-1', '--format=%h %s', ref).slice(0, 70)}`);
  console.log(`${''.padEnd(34)}${'baseline'.padStart(10)}${'now'.padStart(10)}${'change'.padStart(9)}  budget`);
  const over: Metric[] = [];
  for (const [k, [label, unit]] of Object.entries(METRICS) as [Metric, readonly [string, string]][]) {
    const change = (now![k] / old![k] - 1) * 100;
    if (change > config.budget[k]) over.push(k);
    console.log(`${label.padEnd(34)}${old![k].toFixed(0).padStart(7)} ${unit}${now![k].toFixed(0).padStart(7)} ${unit}${`${change >= 0 ? '+' : ''}${change.toFixed(1)}%`.padStart(9)}  +${config.budget[k]}%${over.includes(k) ? '  OVER' : ''}`);
  }
  if (over.length) {
    console.log(`\nOver budget: ${over.join(', ')}. To find the rules: node tools/perf.ts --rules`);
    process.exitCode = 1;
  }
}

// not when tools/perf-phone.ts imports this
if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
