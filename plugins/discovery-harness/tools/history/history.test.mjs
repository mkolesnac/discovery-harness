/**
 * history: what is due (pure), then the tool before and after a week's run in the
 * fixture.
 */
import { afterAll, describe, expect, test } from 'vitest';

import { cleanup, makeProject, run } from '../../tests/helpers.mjs';
import { dueStatus } from './historyLib.mjs';

afterAll(cleanup);

const base = { today: '2026-12-17', lagDays: 3, backfill: 2, hasReport: false, searchConnected: true };

describe('what is due', () => {
  test('the fact check is due where the week has fact answers and no verdicts yet; the crawler check where the site has none this week', () => {
    expect(dueStatus({ ...base, inventory: [], baseline: null, hasFactAnswers: true }).factsDue).toBe(true);
    expect(dueStatus({ ...base, inventory: [{ week: '2026-W51', facts: true }], baseline: null, hasFactAnswers: true }).factsDue).toBe(false);
    expect(dueStatus({ ...base, searchConnected: false, inventory: [], baseline: null, hasSite: true }).indexDue).toBe(true);
    expect(dueStatus({ ...base, searchConnected: false, inventory: [{ week: '2026-W51', access: true }], baseline: null, hasSite: true }).indexDue).toBe(false);
  });

  test('a first week: everything', () => {
    expect(dueStatus({ ...base, inventory: [], baseline: null })).toEqual({
      today: '2026-12-17',
      week: '2026-W51',
      lastFinalSearchWeek: '2026-W50',
      searchDue: ['2026-W49', '2026-W50'],
      indexDue: true,
      aiDue: true,
      candidatesDue: true,
      placesDue: true,
      tuningDue: true,
      competitorsDue: false,
      changesDue: false,
      watchDue: false,
      factsDue: false,
      watchListDue: true,
      reportDue: true,
      baseline: null,
      missedAiWeeks: [],
    });
  });

  test('weeks with no AI check since the baseline are named', () => {
    const inventory = [
      { week: '2026-W47', search: true, searchFinal: true, index: true, ai: true },
      { week: '2026-W49', search: true, searchFinal: true, index: true, ai: true },
      { week: '2026-W50', search: true, searchFinal: true },
    ];
    const s = dueStatus({ ...base, inventory, baseline: { week: '2026-W47' } });
    expect(s.missedAiWeeks).toEqual(['2026-W48', '2026-W50']);
    expect(s.searchDue).toEqual(['2026-W48']);
  });

  test('without Search Console, search and index status are not due', () => {
    const s = dueStatus({ ...base, inventory: [], baseline: null, searchConnected: false });
    expect(s.searchDue).toEqual([]);
    expect(s.indexDue).toBe(false);
  });

  test("the competitors' pages are due once a record exists, until this week's check", () => {
    expect(dueStatus({ ...base, inventory: [], baseline: null, hasCompetitorRecords: true }).competitorsDue).toBe(true);
    expect(dueStatus({ ...base, inventory: [{ week: '2026-W51', competitors: true }], baseline: null, hasCompetitorRecords: true }).competitorsDue).toBe(false);
  });

  test("the app's changes are due where the settings name its source, until this week's look", () => {
    expect(dueStatus({ ...base, inventory: [], baseline: null, hasApp: true }).changesDue).toBe(true);
    expect(dueStatus({ ...base, inventory: [{ week: '2026-W51', changes: true }], baseline: null, hasApp: true }).changesDue).toBe(false);
    expect(dueStatus({ ...base, inventory: [], baseline: null, hasWatchList: true })).toMatchObject({ watchDue: true, watchListDue: false });
    expect(dueStatus({ ...base, inventory: [{ week: '2026-W51', watch: true }], baseline: null, hasWatchList: true }).watchDue).toBe(false);
  });
});

describe('run in the fixture', () => {
  test('before and after the week is measured', () => {
    const { dir, env } = makeProject();
    expect(JSON.parse(run(['history', '--json'], { cwd: dir, env }).stdout)).toMatchObject({ week: '2026-W51', aiDue: true, indexDue: true, searchDue: expect.arrayContaining(['2026-W39', '2026-W50']) });
    for (const t of ['search-data', 'index-status', 'ai-check', 'report']) run([t], { cwd: dir, env });
    const r = run(['history'], { cwd: dir, env });
    expect(r.stdout.trim().split('\n')).toEqual(['week 2026-W51 (today 2026-12-17)', 'search data: nothing due', 'index status: done', 'AI check: done', 'fact check: done, or no fact answers this week', 'page suggestions: due', 'places worth a mention: due', 'pages worth a fix: due', "competitors' pages: done, or no record yet", 'app changes: due', 'news on the watch list: no watch list yet: the run drafts one', 'report: done', 'baseline: 2026-W51']);
  });
});
