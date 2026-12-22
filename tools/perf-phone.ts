// The performance check on an Android phone over adb (USB debugging on, screen unlocked): what
// tools/perf.ts measures on this machine, as the phone does it. A report only: there are no
// budgets, and nothing fails on a slowdown.
//
// chrome  builds the site from the baseline commit (test/perf.json) and from the working tree,
//         serves both to the phone's Chrome through `adb reverse`, times each site's own worker
//         (three rounds, alternating, best kept), then times Check to results on the page for
//         the working tree. The test tab's stored data is cleared afterwards.
// app     times the installed app's worker in its own WebView, and reports its memory. Needs a
//         debug build installed (release builds can't be inspected). It measures whatever build
//         is on the phone; nothing is installed or typed into the app.
//
// Loads are repeat visits (data already cached), not first downloads.
//
// Usage (from the repo root): node tools/perf-phone.ts [chrome|app] [--ref <commit>]
// Both by default. adb is taken from ANDROID_HOME (default C:/Android/sdk).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { checkout, config, longSentence, root, sentences } from './perf.ts';

const adbExe = path.join(process.env.ANDROID_HOME ?? 'C:/Android/sdk', 'platform-tools', 'adb');
const adb = (...a: string[]) => execFileSync(adbExe, a, { encoding: 'utf8' });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const temperature = () => Number(/temperature: (\d+)/.exec(adb('shell', 'dumpsys', 'battery'))?.[1]) / 10;

const all = sentences();
const long = longSentence(all);

type Times = Record<'load' | 'first' | 'check' | 'long', number>;
const LABELS: Record<keyof Times, string> = {
  load: 'load (data cached)', first: 'first check', check: 'checking, per 1000 sentences', long: 'long sentence (1500 words)',
};
const best = (a: Times | undefined, b: Times): Times =>
  a ? (Object.fromEntries(Object.entries(b).map(([k, v]) => [k, Math.min(v, a[k as keyof Times])])) as Times) : b;

function table(columns: Record<string, Times>) {
  console.log(''.padEnd(34) + Object.keys(columns).map((c) => c.padStart(12)).join(''));
  for (const [k, label] of Object.entries(LABELS)) {
    console.log(label.padEnd(34) + Object.values(columns).map((t) => `${t[k as keyof Times].toFixed(0)} ms`.padStart(12)).join(''));
  }
}

/** A DevTools connection to one page. */
async function connect(url: string) {
  const ws = new WebSocket(url);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0;
  const pending = new Map<number, (m: any) => void>();
  ws.onmessage = (ev) => { const m = JSON.parse(String(ev.data)); pending.get(m.id)?.(m); pending.delete(m.id); };
  const send = (method: string, params: object = {}) =>
    new Promise<any>((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const evaluate = async (expression: string): Promise<any> => {
    const m = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (m.error || m.result.exceptionDetails) throw new Error(JSON.stringify(m.error ?? m.result.exceptionDetails).slice(0, 600));
    return m.result.result.value;
  };
  return { send, evaluate, close: () => ws.close() };
}

// Run in the page, as source text: the worker's address, and its times from outside.
const FIND_WORKER = `(async () => {
  const base = new URL('./index.html', location.href);
  const page = await (await fetch(base)).text();
  const js = new URL(page.match(/src="([^"]*index-[^"]*\\.js)"/)[1], base);
  return new URL((await (await fetch(js)).text()).match(/worker-[\\w-]+\\.js/)[0], js).href;
})()`;

const BENCH = `async (url, all, long) => {
  const t0 = performance.now();
  const w = new Worker(url, { type: 'module' });
  let want, done, fail;
  w.onmessage = (e) => { if (e.data.type === want) done(); else if (/rror/.test(e.data.type)) fail(new Error(e.data.message)); };
  const wait = (type) => new Promise((r, j) => { want = type; done = r; fail = j; });
  await wait('ready');
  const load = performance.now() - t0;
  let id = 0;
  const run = async (text) => {
    const t = performance.now();
    const p = wait('result');
    w.postMessage({ type: 'check', id: ++id, text });
    await p;
    return performance.now() - t;
  };
  // each sentence is sent once: the worker keeps the results of text it has seen
  const first = await run(all.slice(0, 20).join('\\n'));
  const check = (await run(all.slice(20).join('\\n'))) / (all.length - 20) * 1000;
  const longMs = await run(long);
  w.terminate();
  return { load, first, check, long: longMs };
}`;
const bench = (worker: string) => `(${BENCH})(${JSON.stringify(worker)}, ${JSON.stringify(all)}, ${JSON.stringify(long)})`;

/** Check to results drawn, in the page as a user does it. */
const ui = (text: string) => `(async () => {
  const until = (s) => new Promise((r) => { const f = () => document.body.dataset.state === s ? r() : setTimeout(f, 10); f(); });
  await until('ready');
  const input = document.getElementById('input');
  input.value = ${JSON.stringify(text)};
  input.dispatchEvent(new Event('input'));
  const t = performance.now();
  document.getElementById('check').click();
  await until('done');
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  return { ms: performance.now() - t, chars: input.value.length };
})()`;

/** The site of the tree at `dir`, built into the temp directory. */
function build(dir: string, name: string): string {
  const modules = path.join(dir, 'node_modules');
  if (!fs.existsSync(modules)) fs.symlinkSync(path.join(root, 'node_modules'), modules, 'junction');
  const out = path.join(os.tmpdir(), 'gramadoir-perf', `site-${name}`);
  execFileSync(process.execPath, [path.join(root, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--config', 'vite.config.ts', '--outDir', out],
    { cwd: dir, stdio: ['ignore', 'ignore', 'inherit'] });
  return out;
}

const TYPES: Record<string, string> = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
};
function serve(site: string, port: number) {
  return http.createServer((req, res) => {
    const p = path.posix.normalize(decodeURIComponent(req.url!.split('?')[0]));
    // an empty page of the site's origin, so the site's own worker isn't running during a measurement
    if (p === '/blank.html') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<!DOCTYPE html>'); }
    const f = path.join(site, p.endsWith('/') ? `${p}index.html` : p);
    if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(f)] ?? 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  }).listen(port, '127.0.0.1');
}

async function chrome(ref: string) {
  const names = [`${ref.slice(0, 7)}`, 'now'];
  const sites = [build(checkout(ref), 'base'), build(root, 'now')];
  const ports = [8801, 8802];
  const url = (i: number, page = 'blank.html') => `http://localhost:${ports[i]}/${page}`;
  const servers = sites.map((s, i) => serve(s, ports[i]));
  let tab: Awaited<ReturnType<typeof connect>> | undefined;
  try {
    for (const p of ports) adb('reverse', `tcp:${p}`, `tcp:${p}`);
    adb('forward', 'tcp:9222', 'localabstract:chrome_devtools_remote');
    adb('shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', url(0), 'com.android.chrome');
    await sleep(3000);
    const pages = (await (await fetch('http://127.0.0.1:9222/json')).json()) as { url: string; webSocketDebuggerUrl: string }[];
    tab = await connect(pages.find((p) => p.url.startsWith(url(0)))!.webSocketDebuggerUrl);
    const go = async (to: string) => { await tab!.send('Page.navigate', { url: to }); await sleep(1500); };

    console.log(`Chrome: battery ${temperature()} °C`);
    const workers: string[] = [];
    for (const i of [0, 1]) { // fill the data cache; not counted
      await go(url(i));
      workers[i] = await tab.evaluate(FIND_WORKER);
      await tab.evaluate(bench(workers[i]));
    }
    const results: Times[] = [];
    for (let round = 0; round < 3; round++) {
      for (const i of round % 2 ? [1, 0] : [0, 1]) {
        await go(url(i));
        results[i] = best(results[i], await tab.evaluate(bench(workers[i])));
      }
    }
    table({ [names[0]]: results[0], [names[1]]: results[1] });
    console.log('\nCheck to results on the page (now):');
    for (const count of [20, 100, 500]) {
      await go(url(1, `?n=${count}`));
      await sleep(2500);
      const r = await tab.evaluate(ui(all.slice(0, count).join(' ')));
      console.log(`  ${count} sentences (${r.chars} characters): ${r.ms.toFixed(0)} ms`);
    }
    console.log(`battery ${temperature()} °C`);
  } finally {
    if (tab) {
      for (const p of ports) await tab.send('Storage.clearDataForOrigin', { origin: `http://localhost:${p}`, storageTypes: 'all' });
      await tab.send('Page.close');
      tab.close();
    }
    for (const p of ports) adb('reverse', '--remove', `tcp:${p}`);
    adb('forward', '--remove', 'tcp:9222');
    servers.forEach((s) => s.close());
  }
}

async function app() {
  adb('shell', 'am', 'start', '-n', 'irish.grammar/.MainActivity');
  await sleep(2500);
  const pid = adb('shell', 'pidof', 'irish.grammar').trim();
  const pss = (p: string) => (Number(/TOTAL PSS:\s+(\d+)/.exec(adb('shell', 'dumpsys', 'meminfo', p))?.[1]) / 1024).toFixed(0);
  const renderer = adb('shell', 'ps', '-A', '-o', 'PID,NAME').split('\n').find((l) => /irish\.grammar.*webview.*sandboxed/.test(l))?.trim().split(/\s+/)[0];
  const version = /versionName=(\S+)/.exec(adb('shell', 'dumpsys', 'package', 'irish.grammar'))?.[1];
  // read before the measurement starts more workers
  console.log(`\nApp ${version}: memory ${pss(pid)} MB (app)${renderer ? `, ${pss(renderer)} MB (WebView renderer)` : ''}`);
  adb('forward', 'tcp:9230', `localabstract:webview_devtools_remote_${pid}`);
  try {
    const pages = (await (await fetch('http://127.0.0.1:9230/json')).json()) as { type: string; webSocketDebuggerUrl: string }[];
    const c = await connect(pages.find((p) => p.type === 'page')!.webSocketDebuggerUrl);
    const worker: string = await c.evaluate(FIND_WORKER);
    let result: Times | undefined;
    for (let i = 0; i < 3; i++) result = best(result, await c.evaluate(bench(worker)));
    table({ installed: result! });
    c.close();
  } finally {
    adb('forward', '--remove', 'tcp:9230');
  }
}

const args = process.argv.slice(2);
const at = args.indexOf('--ref');
const ref = at >= 0 ? args.splice(at, 2)[1] : config.baseline;
const only = args[0];
if (only !== 'app') await chrome(ref);
if (only !== 'chrome') await app();
