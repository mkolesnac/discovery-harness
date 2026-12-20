/**
 * preview: the questions' evidence, the searches and what a new page waits on (pure),
 * then the command in the fixture, set up and not, writing nothing either way.
 */
import { readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

import { afterAll, describe, expect, test } from 'vitest';

import { cleanup, makeProject, run } from '../../tests/helpers.mjs';
import { questionsOf, previewText, searchesOf, waitsOn } from './previewLib.mjs';

afterAll(cleanup);

/** Every file under a folder with its size and time, .git included: a write anywhere changes it. */
function snapshot(...dirs) {
  const out = {};
  const walk = (root, dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, e.name);
      if (e.isDirectory()) walk(root, full);
      else {
        const st = statSync(full);
        out[`${root}:${relative(root, full)}`] = `${st.size}:${st.mtimeMs}`;
      }
    }
  };
  for (const d of dirs) walk(d, d);
  return out;
}

describe('the pure half', () => {
  const set = { questions: [{ id: 'q01', kind: 'problem', text: 'How?' }, { id: 'q02', kind: 'brand', text: 'Is it good?' }] };
  const ai = {
    week: '2026-W51',
    results: [
      { question: 'q01', assistant: 'chatgpt', mentioned: false, cited: false, competitorsNamed: ['Ledgerly'], citedDomains: ['forum.example'] },
      { question: 'q01', assistant: 'claude', mentioned: false, cited: false, competitorsNamed: [], citedDomains: ['forum.example', 'blog.example'] },
      { question: 'q01', assistant: 'gemini', error: 'timeout' },
      { question: 'q02', assistant: 'chatgpt', mentioned: true, cited: true, competitorsNamed: [], citedDomains: [] },
    ],
  };

  test('each question with who answers it without naming the product', () => {
    const [a, b] = questionsOf(set, ai, 2);
    expect(a).toMatchObject({ id: 'q01', measured: true, assistantsNotNaming: ['chatgpt', 'claude'], passesAssistantBar: true, competitorsNamed: ['Ledgerly'], citedInstead: ['forum.example', 'blog.example'] });
    expect(b).toMatchObject({ measured: true, assistantsNotNaming: [], passesAssistantBar: false });
  });

  test('before any AI check every question is unmeasured, and with no set there is nothing', () => {
    expect(questionsOf(set, null, 2).every((q) => !q.measured && !q.passesAssistantBar)).toBe(true);
    expect(questionsOf(null, ai, 2)).toBeNull();
  });

  test('the searches, each with its most seen page, most seen first', () => {
    const search = { queryPages: [{ query: 'a', page: '/x', impressions: 3 }, { query: 'a', page: '/y', impressions: 9 }, { query: 'b', page: '/', impressions: 5 }] };
    expect(searchesOf(search)).toEqual([{ query: 'a', impressions: 9, page: '/y' }, { query: 'b', impressions: 5, page: '/' }]);
    expect(searchesOf(null)).toEqual([]);
  });

  test('what a new page waits on, in plain words', () => {
    expect(waitsOn({ settingsFrom: 'file', questionsSaved: true, measured: true, searchConnected: true, held: 0, left: 1 })).toEqual([]);
    const all = waitsOn({ settingsFrom: 'detected', questionsSaved: false, measured: false, searchConnected: false, held: 1, left: 0 });
    expect(all).toHaveLength(5);
    expect(all[0]).toMatch(/not set up yet/);
    expect(waitsOn({ settingsFrom: 'file', questionsSaved: false, measured: true, searchConnected: true, held: 0, left: 1 })[0]).toMatch(/no question set/);
  });

  test('the summary says nothing was written and names the skill for the topics', () => {
    const text = previewText({ product: { name: 'Wordbill', saved: true }, settingsFrom: 'file', language: 'en', regions: ['US'], questions: [], pagesFrom: 'the source folder', pages: [], ceiling: { maxNewPages: 2, weeks: 4, left: 2 }, waitsOn: ['x'] });
    expect(text).toMatch(/nothing written/);
    expect(text).toMatch(/waits on: x/);
    expect(text).toMatch(/\/discovery-harness:preview/);
  });
});

describe('run in the fixture', () => {
  test('set up: the record, the questions, the pages and the ceiling, and nothing written', () => {
    const { dir, env, ctx } = makeProject();
    const before = snapshot(dir);
    const r = run(['preview', '--json'], { cwd: dir, env });
    expect(r.status, r.stderr).toBe(0);
    const p = JSON.parse(r.stdout);
    expect(p.settingsFrom).toBe('file');
    expect(p.product).toMatchObject({ name: 'Wordbill', saved: true });
    expect(p.product.buyers[0].market).toBe('us');
    expect(p.questions.length).toBeGreaterThan(0);
    expect(p.questions.every((q) => q.measured === false)).toBe(true);
    expect(p.pages.length).toBeGreaterThan(0);
    expect(p.ceiling).toMatchObject({ maxNewPages: 2, weeks: 4, left: 2 });
    expect(p.research.kinds).toContain('explainer');
    expect(p.waitsOn.some((w) => /no AI check/.test(w))).toBe(true);
    expect(snapshot(dir)).toEqual(before);
    expect(() => statSync(ctx.stateDir)).toThrow();
  });

  test('after an AI check, each question carries its evidence', () => {
    const { dir, env } = makeProject();
    expect(run(['ai-check'], { cwd: dir, env }).status).toBe(0);
    const p = JSON.parse(run(['preview', '--json'], { cwd: dir, env }).stdout);
    expect(p.measuredWeek).toBe('2026-W51');
    expect(p.questions.some((q) => q.measured)).toBe(true);
    expect(p.waitsOn.some((w) => /no AI check/.test(w))).toBe(false);
  });

  test('not set up: the settings as setup would work them out, and still nothing written', () => {
    const { dir, env, ctx } = makeProject({ settings: false, questions: false, searchConsole: false });
    const before = snapshot(dir);
    const r = run(['preview', '--json'], { cwd: dir, env });
    expect(r.status, r.stderr).toBe(0);
    const p = JSON.parse(r.stdout);
    expect(p.settingsFrom).toBe('detected');
    expect(p.product.saved).toBe(false);
    expect(p.questions).toBeNull();
    expect(p.waitsOn[0]).toMatch(/not set up yet/);
    expect(snapshot(dir)).toEqual(before);
    expect(() => statSync(ctx.stateDir)).toThrow();
    expect(() => statSync(ctx.userStateDir)).toThrow();
  });

  test('the short form, and an argument refused', () => {
    const { dir, env } = makeProject();
    const r = run(['preview'], { cwd: dir, env });
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/^Wordbill: a preview, nothing written/);
    expect(run(['preview', 'write'], { cwd: dir, env }).status).toBe(2);
  });
});
