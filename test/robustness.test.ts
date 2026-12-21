import assert from 'node:assert/strict';
import path from 'node:path';
import { before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Gramadoir } from '../src/engine.ts';
import { loadData } from '../src/node-data.ts';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let gr: Gramadoir;
before(() => {
  gr = new Gramadoir(loadData(path.join(root, 'data')), { fixSpelling: true });
});

describe('the checker never throws on user text', () => {
  it('an all-capitals word with an emphatic ending (IANSA, ian + sa) is tagged, not left as a bare <X>', () => {
    // CNG line 42429: the bare marker made the position regex "<+X>+)" and threw "Unmatched ')'"
    const text = 'Is é an Líonra Idirnáisiúnta Gníomhaíochta maidir le Mionairm (IANSA) a dhéanfaidh obair i gcuibhreann/i gcomhar le UNODA.';
    assert.doesNotThrow(() => gr.grammaticalErrors(text));
    assert.ok(!/<X>(?!<|[^<]*<\/X>)/.test(gr.xmlStream(text).join('')), 'a bare <X> in the tagged text');
    for (const w of ['IANSA', 'MIONNAÍMSE', 'LEABHARSA', 'ABSA']) {
      assert.ok(gr.tagOneWord(w).endsWith(`${w}</B>`) || /<\/X>$/.test(gr.tagOneWord(w)), w);
    }
  });
  it('brackets, slashes and other regex characters around words', () => {
    for (const t of ['Tá (IANSA) ann.', 'Tá [IANSA] ann.', 'Tá *IANSA* ann (a|b) + c? $5 ^ {x}.', 'a/b\\c (((', ')))) Tá sé.', 'Tá an (bhean) agus (an fear).']) {
      assert.doesNotThrow(() => gr.grammaticalErrors(t), t);
    }
  });
});
