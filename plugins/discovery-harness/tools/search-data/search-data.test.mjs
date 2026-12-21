/**
 * search-data: which weeks are due and one week's record (pure), then the tool run
 * against the Wordbill fixture's recorded Search Console.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, describe, expect, test } from 'vitest';

import { cleanup, makeProject, run } from '../../tests/helpers.mjs';
import { generativeAiRecord, totals, weekRecord, weeksToFetch } from './searchDataLib.mjs';

afterAll(cleanup);

describe('which weeks are due', () => {
  test('a first run backfills the window', () => {
    expect(weeksToFetch({ inventory: [], lastFinal: '2026-W50', backfill: 3 })).toEqual(['2026-W48', '2026-W49', '2026-W50']);
  });

  test('later runs fetch the new weeks and the ones held as not final', () => {
    const inventory = [
      { week: '2026-W47', search: true, searchFinal: true },
      { week: '2026-W48', search: true, searchFinal: false },
      { week: '2026-W49', search: false, searchFinal: false, ai: true },
    ];
    expect(weeksToFetch({ inventory, lastFinal: '2026-W50', backfill: 12 })).toEqual(['2026-W48', '2026-W49', '2026-W50']);
    expect(weeksToFetch({ inventory: [{ week: '2026-W50', search: true, searchFinal: true }], lastFinal: '2026-W50', backfill: 12 })).toEqual([]);
  });
});

describe("a week's record", () => {
  test('totals weight the position by impressions', () => {
    expect(totals([{ clicks: 1, impressions: 10, position: 2 }, { clicks: 3, impressions: 30, position: 6 }])).toEqual({ clicks: 4, impressions: 40, ctr: 0.1, position: 5 });
    expect(totals([])).toEqual({ clicks: 0, impressions: 0, ctr: 0, position: null });
  });

  test('final when Google marks no day of the week incomplete', () => {
    const base = { week: '2026-W50', property: 'p', days: [], queries: [], pages: [], fetchedAt: '2026-12-17' };
    expect(weekRecord({ ...base, firstIncompleteDate: '2026-12-15' }).final).toBe(true);
    expect(weekRecord({ ...base, firstIncompleteDate: '2026-12-12' }).final).toBe(false);
    expect(weekRecord({ ...base, firstIncompleteDate: null }).final).toBe(true);
  });

  test("what Google's AI answers sent: totals and pages with no position, null where not asked, the error where it failed", () => {
    expect(generativeAiRecord(null)).toBeNull();
    expect(generativeAiRecord({ error: 'Search Console failed (400)' })).toEqual({ error: 'Search Console failed (400)' });
    const days = [{ date: '2026-12-07', clicks: 1, impressions: 30, ctr: 0.0333, position: null }, { date: '2026-12-08', clicks: 0, impressions: 10, ctr: 0, position: null }];
    const pages = [{ page: 'https://wordbill.example/', clicks: 0, impressions: 10, ctr: 0, position: null }, { page: 'https://wordbill.example/pricing', clicks: 1, impressions: 30, ctr: 0.033333, position: null }];
    expect(generativeAiRecord({ days, pages })).toEqual({ totals: { clicks: 1, impressions: 40, ctr: 0.025 }, pages: [{ page: 'https://wordbill.example/pricing', clicks: 1, impressions: 30, ctr: 0.0333 }, { page: 'https://wordbill.example/', clicks: 0, impressions: 10, ctr: 0 }] });
  });
});

describe('run against the fixture', () => {
  test('lists the properties', () => {
    const { dir, env } = makeProject();
    const r = run(['search-data', '--properties'], { cwd: dir, env });
    expect(r.status).toBe(0);
    expect(r.stdout.trim()).toBe('sc-domain:wordbill.example  (siteOwner)');
  });

  test('a first run fetches twelve weeks, a second finds nothing due', () => {
    const { dir, env, ctx } = makeProject();
    const r = run(['search-data'], { cwd: dir, env });
    expect(r.stderr).toBe('');
    expect(r.stdout.trim().split('\n')).toHaveLength(12);
    const w50 = JSON.parse(readFileSync(join(ctx.historyDir, '2026-W50', 'search.json'), 'utf8'));
    expect(w50).toMatchObject({ week: '2026-W50', period: { start: '2026-12-07', end: '2026-12-13' }, final: true });
    expect(w50.totals.impressions).toBe(w50.days.reduce((s, d) => s + d.impressions, 0));
    expect(w50.queries[0].query).toBe('translation invoice template');
    expect(w50.generativeAi.totals).toEqual({ clicks: 6, impressions: w50.generativeAi.pages.reduce((n, p) => n + p.impressions, 0), ctr: expect.any(Number) });
    expect(w50.generativeAi.pages[0]).toMatchObject({ page: 'https://wordbill.example/features/word-counts', clicks: 1 });
    expect(w50.generativeAi.pages[0]).not.toHaveProperty('position');
    // What Google confirmed it changed in its search that week, from its status dashboard.
    expect(w50.googleUpdates.map((u) => [u.name, u.begin, u.end])).toEqual([['December 2026 spam update', '2026-12-08', '2026-12-09'], ['December 2026 core update', '2026-12-02', '2026-12-18']]);
    const w45 = JSON.parse(readFileSync(join(ctx.historyDir, '2026-W45', 'search.json'), 'utf8'));
    expect(w45.googleUpdates).toEqual([{ name: 'Serving was experiencing an issue', service: 'Serving', kind: 'issue', begin: '2026-11-02', end: '2026-11-02', url: 'https://status.search.google.com/incidents/serving' }]);
    expect(run(['search-data'], { cwd: dir, env }).stdout.trim()).toBe('search data: nothing due');
  });

  test('without the key file it says so and fails', () => {
    const { dir, env } = makeProject({ searchConsole: false });
    const r = run(['search-data'], { cwd: dir, env });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/^search-data: the Search Console key file is missing/);
  });
});
