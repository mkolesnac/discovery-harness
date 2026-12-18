/**
 * product: the record's form and checks (pure), then a project taken from nothing to a
 * report: setup asks for the record, the record is written, and every tool runs on it.
 */
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, describe, expect, test } from 'vitest';

import { checkProduct, formatProduct, parseProduct } from '../../lib/product.mjs';
import { cleanup, makeProject, run } from '../../tests/helpers.mjs';
import { draftSources } from './productLib.mjs';

afterAll(cleanup);

const WORDBILL = {
  name: 'Wordbill',
  paragraph: 'Wordbill is invoicing for freelance translators: it counts the words of each source file, applies the client\'s per-word rate and minimum fee, and sends a dated invoice.',
  does: ['Counts the words of .docx, .xliff and .txt files.', "Applies each client's per-word rate and minimum fee."],
  never: ['It does not translate anything.'],
  buyers: [{ name: 'The freelance translator', text: 'Works alone for six to twelve agencies and bills per source word.', market: 'US' }],
};

describe('the product record', () => {
  test('written and read back', () => {
    const text = formatProduct({ ...WORDBILL, buyers: [{ ...WORDBILL.buyers[0], market: 'us' }], confirmed: '2026-12-18' });
    expect(text.split('\n')[0]).toBe('# What Wordbill does — the product, as discovery-harness reads it');
    const back = parseProduct(text);
    expect(back).toMatchObject({ name: 'Wordbill', confirmed: '2026-12-18', does: WORDBILL.does, never: WORDBILL.never });
    expect(back.buyers).toEqual([{ name: 'The freelance translator', market: 'us', text: expect.stringContaining('bills per source word') }]);
    expect(checkProduct(back)).toEqual([]);
  });

  test('a record too thin to draft from is refused, item by item', () => {
    expect(checkProduct({ name: '', paragraph: 'Short.', does: [], buyers: [{ name: 'B', market: 'usa' }] })).toEqual([
      'the product has no name',
      '"In one paragraph" says too little to draft a question from',
      '"What it does" lists nothing',
      'B: give a two-letter market (us, cz, gb …)',
    ]);
  });

  test("the draft's sources", () => {
    const s = draftSources({ readme: 'a\nb', manifest: { name: 'wordbill', description: 'Invoicing', private: true }, docs: ['docs/x.md'] });
    expect(s.readme).toEqual({ text: 'a\nb', cut: false });
    expect(s.manifest).toEqual({ name: 'wordbill', description: 'Invoicing', homepage: null });
  });
});

describe('run in a project', () => {
  test('from nothing to a report: setup asks for the record, then everything runs on it', () => {
    const { dir, env } = makeProject({ settings: false });
    rmSync(join(dir, 'discovery', 'product.md'));
    let dry = JSON.parse(run(['setup', '--dry-run', '--json'], { cwd: dir, env }).stdout);
    expect(dry.ask.map((a) => a.key)).toEqual(['product']);
    expect(dry.settings).toMatchObject({ productRecord: 'discovery/product.md', language: 'en' });
    expect(run(['product', 'show'], { cwd: dir, env }).stdout.trim()).toBe('no product record yet (discovery/product.md)');

    const w = run(['product', 'write'], { cwd: dir, env, input: JSON.stringify(WORDBILL) });
    expect(w.stdout.trim()).toBe('wrote the product record for Wordbill (discovery/product.md)');
    expect(readFileSync(join(dir, 'discovery', 'product.md'), 'utf8')).toContain('- Market: us.');
    expect(run(['product', 'show'], { cwd: dir, env }).stdout.trim()).toBe('Wordbill: product record discovery/product.md, confirmed 2026-12-17, 1 kind(s) of buyer');

    dry = JSON.parse(run(['setup', '--dry-run', '--json'], { cwd: dir, env }).stdout);
    expect(dry.ask).toEqual([]);
    expect(run(['setup', '--yes', '--set', 'siteRoot=site'], { cwd: dir, env }).status).toBe(0);
    const s = JSON.parse(readFileSync(join(dir, 'discovery-harness.json'), 'utf8'));
    expect(s).toMatchObject({ siteRoot: 'site', productRecord: 'discovery/product.md', product: { name: 'Wordbill' }, language: 'en', market: 'US' });

    const src = JSON.parse(run(['questions', 'sources'], { cwd: dir, env }).stdout);
    expect(src.facts['In one paragraph']).toMatch(/^Wordbill is invoicing/);
    expect(src.buyers[0]).toMatchObject({ name: 'The freelance translator', market: 'us' });

    for (const t of ['search-data', 'index-status', 'ai-check']) expect(run([t], { cwd: dir, env }).status).toBe(0);
    const r = JSON.parse(run(['report', '--json'], { cwd: dir, env }).stdout);
    expect(readFileSync(r.path, 'utf8')).toContain('- 2026-12-08: The Wordbill site');
  });

  test("the draft's sources come from the repository", () => {
    const { dir, env } = makeProject();
    writeFileSync(join(dir, 'README.md'), '# Wordbill\n\nInvoicing for translators.\n');
    const s = JSON.parse(run(['product', 'sources'], { cwd: dir, env }).stdout);
    expect(s.readme.text).toContain('Invoicing for translators.');
  });
});
