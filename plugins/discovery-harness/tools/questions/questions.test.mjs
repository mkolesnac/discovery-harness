/**
 * questions: the searches a draft reads and the stdin a write takes (pure), then the
 * tool's three commands in the fixture.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, describe, expect, test } from 'vitest';

import { cleanup, makeProject, run } from '../../tests/helpers.mjs';
import { parseWanted, productNames, topSearches } from './questionsLib.mjs';

afterAll(cleanup);

describe('the pure half', () => {
  test('the newest weeks summed, most seen first', () => {
    const w = (qs) => ({ queries: qs.map(([query, impressions]) => ({ query, impressions, clicks: 0 })) });
    expect(topSearches([w([['old', 999]]), w([['a', 1], ['b', 5]]), w([['a', 9]])], { weeks: 2, limit: 5 }).map((s) => [s.query, s.impressions])).toEqual([['a', 10], ['b', 5]]);
  });

  test("the product's names include its domain", () => {
    expect(productNames({ siteUrl: 'https://www.wordbill.example', product: { name: 'Wordbill', aliases: ['WordBill'] } })).toEqual(['Wordbill', 'WordBill', 'wordbill.example']);
  });

  test('stdin is a list of kind and text', () => {
    expect(parseWanted('[{"kind":"brand","text":" Is X good? "}]')).toEqual([{ kind: 'brand', text: 'Is X good?' }]);
    expect(() => parseWanted('{}')).toThrow(/not a list/);
    expect(() => parseWanted('[{"kind":"x","text":"a"}]')).toThrow(/item 1 has kind "x"/);
  });
});

describe('run in the fixture', () => {
  test('sources: the product record, its buyers, the searches and the set', () => {
    const { dir, env } = makeProject();
    run(['search-data'], { cwd: dir, env });
    const r = run(['questions', 'sources'], { cwd: dir, env });
    expect(r.status).toBe(0);
    const s = JSON.parse(r.stdout);
    expect(s.product).toBe('Wordbill');
    expect(s.facts['In one paragraph']).toMatch(/^Wordbill is invoicing for freelance translators/);
    expect(s.buyers[0].name).toBe('The freelance translator');
    expect(s.searches[0].query).toBe('translation invoice template');
    expect(s.current.questions).toHaveLength(6);
  });

  test('check: the fixture set is fine', () => {
    const { dir, env } = makeProject();
    expect(run(['questions', 'check'], { cwd: dir, env }).stdout.trim()).toBe('question set version 1: 6 questions, ok');
  });

  test('write: a new set, then a change that keeps ids and raises the version', () => {
    const { dir, env } = makeProject({ questions: false });
    const first = [
      { kind: 'category', text: "What's the best invoicing software for freelance translators?" },
      { kind: 'problem', text: 'How do I invoice per word?' },
      { kind: 'problem', text: 'How do I bill a minimum fee?' },
      { kind: 'alternative', text: 'What replaces a billing spreadsheet?' },
      { kind: 'brand', text: 'Is Wordbill any good?' },
    ];
    expect(run(['questions', 'check'], { cwd: dir, env }).status).toBe(1);
    let r = run(['questions', 'write'], { cwd: dir, env, input: JSON.stringify(first) });
    expect(r.stdout.trim()).toBe('wrote question set version 1: 5 questions (discovery/questions.md)');
    r = run(['questions', 'write'], { cwd: dir, env, input: JSON.stringify([...first.slice(1), { kind: 'comparison', text: 'Which apps count .xliff words?' }]) });
    expect(r.stdout.trim()).toBe('wrote question set version 2: 5 questions (discovery/questions.md)');
    const text = readFileSync(join(dir, 'discovery', 'questions.md'), 'utf8');
    expect(text).toContain('| q02 | problem | How do I invoice per word? |');
    expect(text).toContain('| q06 | comparison | Which apps count .xliff words? |');
    expect(text).toContain('Retired: q01.');
    expect(text).toContain('Version 2, confirmed 2026-12-17.');
  });

  test('write refuses a set the check fails, and writes nothing', () => {
    const { dir, env } = makeProject({ questions: false });
    const r = run(['questions', 'write'], { cwd: dir, env, input: JSON.stringify([{ kind: 'category', text: 'Is Wordbill best?' }]) });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('q01: only a brand or fact question names the product');
    expect(run(['questions', 'check'], { cwd: dir, env }).stderr).toMatch(/no question set yet/);
  });
});
