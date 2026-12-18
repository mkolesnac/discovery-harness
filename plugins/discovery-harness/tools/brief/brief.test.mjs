/**
 * brief: the form written and read back and its rules (pure), then write, the weekly
 * cap, list, and a draft put on a branch without touching the checkout.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, describe, expect, test } from 'vitest';

import { checkBrief, checkPage, formatBrief, parseBrief, slugOf } from '../../lib/brief.mjs';
import { FIXTURE, cleanup, git, makeProject, run } from '../../tests/helpers.mjs';

afterAll(cleanup);

const BRIEF = JSON.parse(readFileSync(join(FIXTURE, 'brief.json'), 'utf8'));
const FACTS = { 'In one paragraph': 'Wordbill counts words.', 'What it does': '- Applies each client\'s per-word rate and minimum fee.\n- Plans: $12 a month.', 'What it never does': '- It does not translate anything.' };

describe('the form', () => {
  test('written and read back', () => {
    const b = parseBrief(formatBrief({ ...BRIEF, language: 'en' }, { product: 'Wordbill', written: '2026-12-17' }));
    expect(b).toMatchObject({ question: BRIEF.question, questionId: 'q02', route: '/blog/per-word-minimum-fee', written: '2026-12-17', language: 'en', buyer: 'The freelance translator' });
    expect(b.claims).toEqual(BRIEF.claims);
    expect(b.unique).toEqual(BRIEF.unique);
    expect(b.mustNot).toEqual(BRIEF.mustNot);
    expect(b.links).toEqual(BRIEF.links);
    expect(b.searches).toEqual([{ query: 'how to invoice a translation agency', impressions: 137 }]);
  });

  test('a slug from the route, else the question', () => {
    expect(slugOf('/blog/Per-Word Fee/')).toBe('per-word-fee');
    expect(slugOf('', 'Jak fakturovat za slovo?')).toBe('jak-fakturovat-za-slovo');
  });
});

describe('the rules', () => {
  const ctx = { factSections: FACTS, product: 'Wordbill' };

  test('the fixture brief keeps them', () => {
    expect(checkBrief(BRIEF, ctx)).toEqual([]);
  });

  test('no basis, an unknown fact, a number not in its fact, an undated source, nothing unique', () => {
    const bad = {
      ...BRIEF,
      claims: [{ text: 'It saves 3 hours a month.', fact: 'What it does' }, { text: 'Rated 4.8 out of 5.', fact: 'What it does' }, { text: 'Agencies pay late.', source: { url: 'https://x.example/', read: null } }, { text: 'Floating.' }, { text: 'x', fact: 'Prices' }],
      unique: [],
    };
    expect(checkBrief(bad, ctx)).toEqual([
      '"What only Wordbill can say" is empty: without something only this product can say, there is no page',
      'claim "It saves 3 hours a month.": 3 is not in the record\'s "What it does"',
      'claim "Rated 4.8 out of 5.": 4.8 is not in the record\'s "What it does"',
      'claim "Rated 4.8 out of 5.": 5 is not in the record\'s "What it does"',
      'claim "Rated 4.8 out of 5.": a rating or a quote needs an outside source, not a fact',
      'claim "Agencies pay late.": the source has no date it was read',
      'claim "Floating.": it rests on neither a fact nor a source',
      'claim "x": the product record has no section "Prices"',
    ]);
  });

  test('a number in its fact passes; the weekly cap holds', () => {
    expect(checkBrief({ ...BRIEF, claims: [{ text: 'It costs $12 a month.', fact: 'What it does' }] }, ctx)).toEqual([]);
    expect(checkBrief(BRIEF, { ...ctx, writtenThisWeek: 2, maxPerWeek: 2 })).toEqual(['2 brief(s) were written this week, the most a week takes (2)']);
  });

  test('a page says no more than its brief', () => {
    expect(checkPage('# How\n\n1. Multiply the words by the rate.\n2. Done.', BRIEF)).toEqual([]);
    expect(checkPage('Most agencies pay in 30 days. "Wordbill changed my life," says Jana. ★★★★★', BRIEF)).toEqual([
      'the page states 30, which no claim of the brief holds',
      'the page quotes "Wordbill changed my life,", which no claim of the brief holds',
      'the page states a rating no claim of the brief holds',
    ]);
  });
});

describe('run in the fixture', () => {
  test('write, the cap, list', () => {
    const { dir, env } = makeProject();
    let r = run(['brief', 'write'], { cwd: dir, env, input: JSON.stringify(BRIEF) });
    expect(r.stdout.trim()).toBe('wrote the brief for /blog/per-word-minimum-fee (discovery/briefs/per-word-minimum-fee.md)');
    expect(run(['brief', 'write'], { cwd: dir, env, input: JSON.stringify(BRIEF) }).stderr).toMatch(/there is a brief for \/blog\/per-word-minimum-fee already/);
    run(['brief', 'write'], { cwd: dir, env, input: JSON.stringify({ ...BRIEF, questionId: 'q04', route: '/blog/attach-word-count' }) });
    r = run(['brief', 'write'], { cwd: dir, env, input: JSON.stringify({ ...BRIEF, questionId: 'q03', route: '/blog/third' }) });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/2 brief\(s\) were written this week, the most a week takes \(2\)/);
    expect(run(['brief', 'write', '--date', '2026-12-24'], { cwd: dir, env, input: JSON.stringify({ ...BRIEF, questionId: 'q03', route: '/blog/third' }) }).status).toBe(0);
    const list = JSON.parse(run(['brief', 'list', '--json'], { cwd: dir, env }).stdout);
    expect(list.map((b) => [b.route, b.live])).toEqual([['/blog/attach-word-count', null], ['/blog/per-word-minimum-fee', null], ['/blog/third', null]]);
  });

  test('a page is live once an index take lists its address', () => {
    const { dir, env, ctx } = makeProject();
    run(['brief', 'write'], { cwd: dir, env, input: JSON.stringify({ ...BRIEF, route: '/blog/minimum-fees' }) });
    run(['index-status'], { cwd: dir, env });
    expect(JSON.parse(run(['brief', 'list', '--json'], { cwd: dir, env }).stdout)[0].live).toBe('https://wordbill.example/blog/minimum-fees');
    void ctx;
  });

  test('a draft goes on its own branch; the checkout is untouched', () => {
    const { dir, env } = makeProject();
    run(['brief', 'write'], { cwd: dir, env, input: JSON.stringify(BRIEF) });
    const head = git(['rev-parse', 'HEAD'], dir);
    const draft = join(dir, '..', `draft-${Date.now()}.md`);
    writeFileSync(draft, 'Agencies pay in 30 days.\n');
    expect(run(['brief', 'draft-branch', 'per-word-minimum-fee', '--draft', draft], { cwd: dir, env }).stderr).toMatch(/the page states 30/);
    writeFileSync(draft, '# Invoice per word\n\nMultiply the source word count by the per-word rate.\n');
    const r = run(['brief', 'draft-branch', 'per-word-minimum-fee', '--draft', draft], { cwd: dir, env });
    expect(r.stdout).toMatch(/^put the brief and the draft on discovery\/page-per-word-minimum-fee/);
    expect(git(['rev-parse', 'HEAD'], dir)).toBe(head);
    expect(git(['branch', '--show-current'], dir)).toBe('main');
    expect(git(['show', '--name-only', '--format=', 'discovery/page-per-word-minimum-fee'], dir).split('\n').sort()).toEqual(['discovery/briefs/per-word-minimum-fee.md', 'discovery/drafts/per-word-minimum-fee.md']);
    expect(git(['status', '--porcelain'], dir)).toBe('?? discovery/briefs/');
    expect(run(['brief', 'draft-branch', 'per-word-minimum-fee', '--draft', draft], { cwd: dir, env }).stderr).toMatch(/exists already/);
  });
});
