/**
 * report: comparisons, movers, index changes and what needs the owner (pure), then
 * two weeks in the fixture: the first sets the baseline, the second compares with it.
 */
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, describe, expect, test } from 'vitest';

import { FIXTURE, cleanup, makeProject, run, tempDir } from '../../tests/helpers.mjs';
import { change, citedInstead, competitorCounts, googleUpdatesLine, indexChanges, movers, needsYou, rarelyClicked } from './reportLib.mjs';

afterAll(cleanup);

describe('the pure half', () => {
  test('changes', () => {
    expect(change(110, 100)).toBe('+10%');
    expect(change(90, 100)).toBe('−10%');
    expect(change(5, 0)).toBe('new');
    expect(change(5, 5)).toBe('same');
    expect(change(7, 5, { asPercent: false })).toBe('+2');
    expect(change(5, null)).toBe('');
  });

  test("what Google confirmed it changed in its search, beside the numbers", () => {
    const core = { name: 'December 2026 core update', kind: 'ranking', begin: '2026-12-02', end: '2026-12-18' };
    const issue = { name: 'Indexing issue', kind: 'issue', begin: '2026-12-01', end: '2026-12-01' };
    const running = { name: 'Some update', kind: 'ranking', begin: '2026-12-10', end: null };
    expect(googleUpdatesLine({ googleUpdates: [core] }, { googleUpdates: [issue, core] })).toBe('Google confirmed changes to its search in these two weeks: an issue Google reported ("Indexing issue") (Dec 1) and the December 2026 core update (Dec 2 to Dec 18). Part of a rise or fall in the Google numbers above may come from them rather than from the site.');
    expect(googleUpdatesLine({ googleUpdates: [running] }, null)).toBe('Google confirmed a change to its search in this week: the Some update (since Dec 10, still running). Part of a rise or fall in the Google numbers above may come from it rather than from the site.');
    expect(googleUpdatesLine({ googleUpdates: [] }, { googleUpdates: null })).toBe(null);
    expect(googleUpdatesLine(null, null)).toBe(null);
  });

  test('movers count only real moves', () => {
    const wk = (rows) => ({ queries: rows.map(([query, impressions]) => ({ query, impressions })) });
    const m = movers(wk([['a', 200], ['b', 101], ['c', 40]]), wk([['a', 100], ['b', 100], ['d', 50]]), 5);
    expect(m.rising.map((x) => x.query)).toEqual(['a']);
    expect(m.falling.map((x) => x.query)).toEqual(['d']);
    expect(m.fresh.map((x) => x.query)).toEqual(['c']);
  });

  test('seen often, rarely clicked', () => {
    expect(rarelyClicked({ queries: [{ query: 'a', impressions: 60, ctr: 0 }, { query: 'b', impressions: 40, ctr: 0 }, { query: 'c', impressions: 90, ctr: 0.2 }] }, { minImpressions: 50, maxClickRate: 0.01 }).map((q) => q.query)).toEqual(['a']);
  });

  test('pages dropped from Google and pages newly in it', () => {
    const take = (pages) => ({ pages: pages.map(([url, verdict]) => ({ url, verdict, plain: verdict })) });
    const c = indexChanges(take([['/a', 'NEUTRAL'], ['/b', 'PASS'], ['/c', 'NEUTRAL']]), take([['/a', 'PASS'], ['/b', 'NEUTRAL'], ['/c', 'NEUTRAL']]));
    expect(c.dropped.map((p) => p.url)).toEqual(['/a']);
    expect(c.added.map((p) => p.url)).toEqual(['/b']);
    expect(c.notIndexed.map((p) => [p.url, p.isNew])).toEqual([['/a', true], ['/c', false]]);
  });

  test('who is named and cited instead', () => {
    const ai = { competitors: ['L', 'T'], results: [
      { mentioned: false, cited: false, competitorsNamed: ['L'], citedDomains: ['l.example', 'f.example'] },
      { mentioned: true, cited: false, competitorsNamed: ['L', 'T'], citedDomains: ['f.example'] },
      { error: 'x', competitorsNamed: [], citedDomains: [] },
    ] };
    expect(competitorCounts(ai, null)).toEqual([{ name: 'L', now: 2, before: null }, { name: 'T', now: 1, before: null }]);
    expect(citedInstead(ai, 5)).toEqual([{ domain: 'f.example', answers: 1 }, { domain: 'l.example', answers: 1 }]);
  });

  test('a live comparison page whose lines no longer hold needs the owner; one not live yet waits in its section', () => {
    const comparisons = [
      { route: '/compare/a', competitor: 'Ledgerly', live: true, stale: true, reasons: ['"Plans from $9 a month.": its page no longer holds 9'] },
      { route: '/compare/b', competitor: 'Ledgerly', live: false, stale: true, reasons: ['x'] },
    ];
    expect(needsYou({ product: 'Wordbill', searchConnected: true, competitors: { comparisons } })).toEqual([
      'The page /compare/a compares Wordbill with Ledgerly on lines that no longer hold ("Plans from $9 a month.": its page no longer holds 9). The weekly run you type reads Ledgerly\'s pages again and writes a refreshed brief and draft on a branch.',
    ]);
  });

  test('what needs the owner', () => {
    expect(needsYou({ product: 'P', searchConnected: false, ai: { skipped: [{ assistant: 'gemini' }], results: [], competitors: [] }, missedAiWeeks: ['2026-W49'] })).toEqual([
      'Search Console is not connected, so this report has no search data and no index status. The weekly run walks you through it.',
      'Gemini was not asked: its API key is missing.',
      'No AI check was taken in 2026-W49; those weeks stay empty.',
      'No competitors are set, so the report cannot say who is named instead of P. Tell the weekly run which ones to watch.',
    ]);
  });
});

describe('two weeks in the fixture', () => {
  test('the first report sets the baseline; the next week compares with it', () => {
    const { dir, env, ctx } = makeProject();
    for (const t of ['search-data', 'index-status', 'ai-check']) run([t], { cwd: dir, env });
    let r = run(['report', '--json'], { cwd: dir, env });
    expect(r.stderr).toBe('');
    const first = JSON.parse(r.stdout);
    expect(first).toMatchObject({ week: '2026-W51', named: { now: 12, of: 23, before: null } });
    expect(JSON.parse(readFileSync(join(ctx.historyDir, 'baseline.json'), 'utf8'))).toEqual({ week: '2026-W51', searchWeek: '2026-W50', takenAt: '2026-12-17' });
    const md = readFileSync(first.path, 'utf8');
    expect(md).toContain('This week is the baseline.');
    expect(md).toContain('Google confirmed changes to its search in these two weeks: the December 2026 core update (Dec 2 to Dec 18) and the December 2026 spam update (Dec 8 to Dec 9). Part of a rise or fall in the Google numbers above may come from them rather than from the site.');
    expect(md).toContain('| https://wordbill.example/blog/minimum-fees | Google read it and chose not to show it yet | this week |');
    expect(md).toContain('| Which invoicing apps count words in .docx and .xliff files? | named 1st, cited | named 1st, cited | named 1st, cited | failed |');
    expect(md).toMatch(/\| Of them, from Google's AI answers \| 6 of \d+ \| 6 of \d+ \|/);
    expect(md).toContain('| https://wordbill.example/features/word-counts |');
    expect(md).toContain('| Page | Clicks | Shown | In AI answers: clicks | In AI answers: shown |');
    expect(md).toContain('- 2026-12-08: The Wordbill site');

    // A week later: last week's answers stand in for this week's (only the failed one is asked again), and the index is taken again.
    const next = { ...env, DISCOVERY_HARNESS_TODAY: '2026-12-24' };
    cpSync(join(ctx.historyDir, '2026-W51', 'answers'), join(ctx.historyDir, '2026-W52', 'answers'), { recursive: true });
    run(['ai-check'], { cwd: dir, env: next });
    run(['index-status'], { cwd: dir, env: next });
    r = run(['report', '--json'], { cwd: dir, env: next });
    const second = JSON.parse(r.stdout);
    expect(second.week).toBe('2026-W52');
    expect(second.named).toEqual({ now: 12, of: 23, before: 12 });
    const md2 = readFileSync(second.path, 'utf8');
    expect(md2).toContain('The baseline is week 2026-W51.');
    expect(md2).toContain('within what varies from run to run');
    expect(md2).toContain('| https://wordbill.example/about | Google knows it exists but has not read it yet | before this week |');
    expect(JSON.parse(readFileSync(join(ctx.historyDir, 'baseline.json'), 'utf8')).week).toBe('2026-W51');
  });

  test("a brief's page, once live, is tracked under Pages added", () => {
    const { dir, env } = makeProject();
    const brief = JSON.parse(readFileSync(join(FIXTURE, 'brief.json'), 'utf8'));
    run(['brief', 'write'], { cwd: dir, env, input: JSON.stringify({ ...brief, route: '/blog/minimum-fees', searches: [{ query: 'translator minimum fee', impressions: 101 }] }) });
    run(['brief', 'write'], { cwd: dir, env, input: JSON.stringify({ ...brief, questionId: 'q04', route: '/blog/not-built-yet' }) });
    for (const t of ['search-data', 'index-status', 'ai-check']) run([t], { cwd: dir, env });
    const md = readFileSync(JSON.parse(run(['report', '--json'], { cwd: dir, env }).stdout).path, 'utf8');
    expect(md).toContain('| /blog/minimum-fees | 2026-W51 | Google read it and chose not to show it yet | 101, 0 | 1 of 4 | 1 |');
    expect(md).toContain('| /blog/not-built-yet | not live yet | – | – | – | – |');
    expect(md).toContain('robots.txt asks that the site\'s pages not be used to train AI models ("Content-Signal: ai-train=no"). That is your choice to make too, and it keeps the site in AI answers.');
  });

  test('a site not live yet: the AI check and the report run, and nothing asks the owner for Search Console', () => {
    const { dir, env } = makeProject({ searchConsole: false });
    const settingsPath = join(dir, 'discovery-harness.json');
    const s = JSON.parse(readFileSync(settingsPath, 'utf8'));
    writeFileSync(settingsPath, JSON.stringify({ ...s, siteUrl: null, searchConsole: { property: null } }));
    expect(run(['search-data'], { cwd: dir, env }).stdout.trim()).toBe('search data: the site is not in Search Console yet, nothing to fetch');
    expect(JSON.parse(run(['history', '--json'], { cwd: dir, env }).stdout)).toMatchObject({ searchDue: [], indexDue: true, aiDue: true });
    // Before launch, the crawler check reads the robots.txt in the site's source folder.
    expect(run(['index-status'], { cwd: dir, env }).stdout.trim().split('\n')).toEqual(['AI crawlers: may read the site', 'index status: the site has no public address in Search Console yet, nothing to check']);
    expect(JSON.parse(run(['history', '--json'], { cwd: dir, env }).stdout)).toMatchObject({ searchDue: [], indexDue: false, aiDue: true });
    run(['ai-check'], { cwd: dir, env });
    const r = run(['report', '--json'], { cwd: dir, env });
    const summary = JSON.parse(r.stdout);
    expect(summary.needsYou.some((n) => n.includes('Search Console'))).toBe(false);
    expect(summary.named.now).toBe(12);
    const md = readFileSync(summary.path, 'utf8');
    expect(md).toContain('### Can AI search read the site');
    expect(md).toContain('Crawlers that gather text to train models are turned away (GPTBot, CCBot).');
    expect(readFileSync(summary.path, 'utf8')).toContain('The site has no public address yet, so there are no Google numbers');
  });

  test('a live site without Search Console: the report says what is missing', () => {
    const { dir, env } = makeProject({ searchConsole: false });
    run(['ai-check'], { cwd: dir, env });
    const r = run(['report'], { cwd: dir, env });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('Shown in Google: no search data yet');
    expect(r.stdout).toContain('Needs you: Search Console is not connected');
  });

  test('with no site folder, the site changes are left out, nothing else', () => {
    const { dir, env } = makeProject();
    const p = join(dir, 'discovery-harness.json');
    writeFileSync(p, JSON.stringify({ ...JSON.parse(readFileSync(p, 'utf8')), siteRoot: null }));
    run(['ai-check'], { cwd: dir, env });
    const r = run(['report', '--json'], { cwd: dir, env });
    expect(r.status).toBe(0);
    const md = readFileSync(JSON.parse(r.stdout).path, 'utf8');
    expect(md).not.toContain('## What changed on the site');
    expect(md).toContain('## AI answers');
  });

  test('the competitors: how often each is named, the lines that no longer hold, who is named unwatched, and the comparison pages', () => {
    const { dir, env } = makeProject();
    run(['competitors', 'write'], { cwd: dir, env, input: readFileSync(join(FIXTURE, 'ledgerly.json'), 'utf8') });
    run(['ai-check'], { cwd: dir, env });
    run(['brief', 'write'], { cwd: dir, env, input: readFileSync(join(FIXTURE, 'comparison-brief.json'), 'utf8') });
    const replay = tempDir('dsh-replay-');
    cpSync(join(FIXTURE, 'recordings'), replay, { recursive: true });
    const priced = JSON.parse(readFileSync(join(replay, 'competitor-pages.json'), 'utf8')).find((p) => p.match.url.endsWith('/pricing'));
    writeFileSync(join(replay, '0-changed.json'), JSON.stringify([{ ...priced, body: priced.body.replace('$9', '$11') }]));
    run(['competitors', 'check'], { cwd: dir, env: { ...env, DISCOVERY_HARNESS_REPLAY: replay } });
    const md = readFileSync(JSON.parse(run(['report', '--json'], { cwd: dir, env }).stdout).path, 'utf8');
    const part = md.slice(md.indexOf('## Competitors'), md.indexOf('## What changed on the site'));
    expect(part).toContain('| Ledgerly | 9 | – | – | 5 lines, oldest read 2026-12-17 |');
    expect(part).toContain('| Tallybook | 5 | – | – | none yet |');
    expect(part).toContain('- Ledgerly: "Plans from $9 a month." (https://ledgerly.example/pricing, read 2026-12-17): the page no longer holds 9.');
    expect(part).toContain("**Named in this week's answers, not watched:** Quillbill (quillbill.example, 1 answer).");
    expect(part).toContain('| /blog/wordbill-vs-ledgerly | Ledgerly | not yet | need a refresh: "Plans from $9 a month.": its page no longer holds 9 |');
  });
});
