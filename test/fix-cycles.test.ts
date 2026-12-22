// One-click fixes must not go round in a circle (tools/fix-cycles.ts). A loop is a mistake whichever
// form is right, so this needs no verdict on the sentences: many of them are made-up phrases
// (tools/phrases.ts), and none is claimed to be correct or incorrect.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { committedInputs, cycleKey, findCycles, known, searchFrom, wordChange } from '../tools/fix-cycles.ts';

/** A made-up checker: for each sentence, the sentences its fixes lead to (the first button first). */
const graph = (g: Record<string, string[]>) => (s: string) =>
  (g[s] ?? []).map((to, i) => ({ to, rule: 'R', first: i === 0, from: 0, end: to.length }));
const loops = (g: Record<string, string[]>, from = 'a') => searchFrom('test', from, graph(g)).cycles.map((c) => `${c.kind}: ${cycleKey(c)}`);

describe('the loop search', () => {
  it('finds nothing where the fixes come to an end', () => {
    assert.deepEqual(loops({ a: ['b', 'c'], b: ['d'], c: ['d'] }), []);
  });
  it('finds a loop, whichever sentence it starts from', () => {
    const g = { a: ['b'], b: ['c'], c: ['a'] };
    assert.deepEqual(loops(g), ['first: R a -> b | R b -> c | R c -> a']);
    assert.deepEqual(loops(g, 'b'), loops(g));
  });
  it('finds a loop that does not go back to the first sentence', () => {
    assert.deepEqual(loops({ a: ['b'], b: ['c'], c: ['b'] }), ['first: R b -> c | R c -> b']);
  });
  it('tells a loop reached only by another button', () => {
    assert.deepEqual(loops({ a: ['b', 'c'], c: ['a'] }), ['choice: R a -> c | R c -> a']);
  });
  it('reports a fix that never comes to an end', () => {
    const { cycles } = searchFrom('test', 'x', (s) => [{ to: `y ${s}`, rule: 'R', first: true, from: 0, end: 1 }]);
    assert.deepEqual(cycles.map((c) => `${c.kind}: ${cycleKey(c)}`), ['endless: R +y']);
  });
  it('names the words changed', () => {
    assert.equal(wordChange('a b c', 'a d c'), 'b -> d');
    assert.equal(wordChange('a b.', 'a d.'), 'b -> d');
    assert.equal(wordChange('a c', 'a b c'), '+b');
    assert.equal(wordChange('a b c', 'a c'), '-b');
  });
});

describe('the checker\'s fixes', () => {
  it('make no loops but those in test/fix-cycles.known.tsv', async () => {
    const { cycles } = await findCycles(committedInputs());
    const listed = known();
    const found = new Map(cycles.map((c) => [cycleKey(c), c]));
    const fresh = [...found].filter(([k]) => !listed.has(k)).map(([k, c]) => `${k}\n    [${c.set}] ${c.path.join(' => ')}`);
    const gone = [...listed.keys()].filter((k) => !found.has(k));
    // gone: fixed, so take them off the list (node tools/fix-cycles.ts --accept)
    assert.deepEqual({ fresh, gone }, { fresh: [], gone: [] });
  });
});
