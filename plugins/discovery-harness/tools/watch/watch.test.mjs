/**
 * watch: the list's form and rules (regions above all), reading feeds and news pages,
 * the dates an item sets, what counts as new, the run's verdicts (pure); then the tool
 * in the fixture: evidence, write (--fetch), a first check that only notes what is
 * there, a second a week on with new items, two of them urgent, the verdicts, and the
 * report's section.
 */
import { copyFileSync, cpSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, describe, expect, test } from 'vitest';

import { checkWatch, datesIn, feedItems, formatWatch, inRegions, newsSourceProblems, nextWatch, parseWatch, upcoming } from '../../lib/watch.mjs';
import { FIXTURE, cleanup, makeProject, run, tempDir } from '../../tests/helpers.mjs';
import { checkVerdicts, mergeWeek, newItems } from './watchLib.mjs';

afterAll(cleanup);

const LIST = JSON.parse(readFileSync(join(FIXTURE, 'watch.json'), 'utf8'));
const src = (over = {}) => ({ id: 'w01', kind: 'regulator', region: 'CZ', name: 'Úřad', address: 'https://urad.example/rss', why: 'It enforces the law.', ...over });

describe('the list', () => {
  test('it reads back as written, and a source keeps its id by its address', () => {
    const first = nextWatch(null, LIST.sources);
    expect(first.sources.map((s) => s.id)).toEqual(['w01', 'w02', 'w03', 'w04']);
    const text = formatWatch({ product: 'Wordbill', version: first.version, confirmed: '2026-12-17', sources: first.sources });
    const back = parseWatch(text);
    expect(back).toEqual({ version: 1, confirmed: '2026-12-17', sources: first.sources, retired: [] });
    const second = nextWatch(back, [LIST.sources[2], LIST.sources[0], { ...LIST.sources[1], address: 'https://notices.example/rss' }]);
    expect(second.sources.map((s) => s.id)).toEqual(['w03', 'w01', 'w05']);
    expect(second).toMatchObject({ version: 2, retired: ['w02', 'w04'], changed: true });
    expect(nextWatch(back, LIST.sources)).toMatchObject({ version: 1, changed: false });
  });

  test("a law's sources are in the product's regions; releases and news may be global; global regions take every source", () => {
    expect(inRegions(src(), ['CZ', 'EU'])).toBe(true);
    expect(inRegions(src({ region: 'EU' }), ['CZ', 'EU'])).toBe(true);
    expect(inRegions(src({ region: 'DE' }), ['CZ', 'EU'])).toBe(false);
    expect(inRegions(src({ region: 'global' }), ['CZ', 'EU'])).toBe(false);
    expect(inRegions(src({ region: 'global', kind: 'releases' }), ['CZ'])).toBe(true);
    expect(inRegions(src({ region: 'DE' }), ['global'])).toBe(true);
    const list = { version: 1, sources: [src(), src({ id: 'w02', region: 'DE', address: 'https://bund.example/rss' }), src({ id: 'w02', kind: 'blog', region: 'cz', name: '', why: ' ', address: 'urad.example' }), src({ id: 'w04', region: 'global', kind: 'journal', address: 'https://URAD.example/rss/' })] };
    expect(checkWatch(list, { regions: ['CZ', 'EU'], max: 3 })).toEqual([
      'it holds 4 sources; a watch list holds 3 at most',
      'w02: its region, DE, is not one the product is sold in (CZ, EU): a law there does not apply to it',
      'w02: the id is used twice',
      'w02: unknown kind "blog" (regulator, journal, releases, news)',
      'w02: the region is a country code (CZ), EU or global',
      'w02: the source has no name',
      "w02: say why the product's buyers care what it publishes",
      'w02: the address is not a web address (https://…)',
      'w04: a journal belongs to one region; name the one whose law it publishes or enforces',
      'w04: https://URAD.example/rss/ is on the list twice',
    ]);
    expect(checkWatch(list, { regions: undefined, max: 3 })).toEqual(['the settings name no regions yet: setup works them out from the product record (setup --set regions=…)']);
  });
});

test('news is a signal, never the source a claim rests on', () => {
  const list = { sources: nextWatch(null, LIST.sources).sources };
  expect(newsSourceProblems([{ text: 'Agencies raised rates by 5%.', source: { url: 'https://www.translators-weekly.example/2026/rates', read: '2026-12-17' } }, { text: 'A rule.', source: { url: 'https://notices.example/2026/131', read: '2026-12-17' } }, { text: 'A fact.', fact: 'What it does' }], list)).toEqual([
    'claim "Agencies raised rates by 5%.": translators-weekly.example is news on the watch list, a signal and never a source; cite the official text or the page the news reports on',
  ]);
});

describe('reading a source', () => {
  test('an RSS feed, an Atom feed and a news page give their items; a page\'s menu and short links do not', () => {
    const recs = JSON.parse(readFileSync(join(FIXTURE, 'recordings', 'watch.json'), 'utf8'));
    const body = (u) => recs.find((r) => r.match.url === u).body;
    expect(feedItems(body('https://revenue.example/news/rss'), 'https://revenue.example/news/rss')).toEqual([
      { key: 'https://revenue.example/news/holiday-hours', title: 'Office hours over the holidays', url: 'https://revenue.example/news/holiday-hours', published: '2026-12-07', summary: 'Our offices close from 24 December to 1 January.' },
    ]);
    expect(feedItems(body('https://notices.example/feed.atom'), 'https://notices.example/feed.atom')).toMatchObject([{ title: 'Notice 2026-118: fees for copies of records', url: 'https://notices.example/2026/118', published: '2026-12-01' }]);
    expect(feedItems(body('https://xliff.example/news'), 'https://xliff.example/news')).toEqual([{ key: 'https://xliff.example/news/2-2-draft', title: 'XLIFF 2.2 draft open for comment', url: 'https://xliff.example/news/2-2-draft', published: undefined, summary: '' }]);
    expect(feedItems('<a href="https://elsewhere.example/a">A headline long enough to count</a><a href="/b">Short</a>', 'https://news.example/')).toEqual([]);
  });

  test('the dates a text sets, in English and in the product\'s language', () => {
    expect(datesIn('From 31 January 2027, and by February 1, 2027; filed 2027-03-01, published 22.12.2026.')).toEqual(['2027-01-31', '2027-02-01', '2027-03-01', '2026-12-22']);
    expect(datesIn('Účinnost od 1. února 2027, lhůta do 15. března 2027.', 'cs')).toEqual(['2027-02-01', '2027-03-15']);
    expect(datesIn('31.2.2027 is no day; nor is 2027-13-01.')).toEqual([]);
    expect(upcoming(['2026-12-17', '2027-01-31', '2027-03-01', '2026-11-01'], '2026-12-17', 60)).toEqual(['2027-01-31']);
  });

  test('what is new: nothing on a first read or a moved address, then what was not seen, at most the limit', () => {
    const s = { id: 'w01', address: 'https://a.example/rss' };
    const items = ['c', 'b', 'a'].map((k) => ({ key: k, title: k }));
    expect(newItems(s, items, undefined, { max: 5, keep: 10 })).toEqual({ baseline: true, fresh: [], more: 0, seen: ['c', 'b', 'a'] });
    expect(newItems(s, items, { address: 'https://old.example/rss', seen: ['a'] }, { max: 5, keep: 10 }).baseline).toBe(true);
    const got = newItems(s, items, { address: s.address, seen: ['a'] }, { max: 1, keep: 2 });
    expect(got).toMatchObject({ baseline: false, more: 1, seen: ['c', 'b'] });
    expect(got.fresh.map((i) => i.key)).toEqual(['c']);
    expect(got.fresh[0].id).toMatch(/^w01-[0-9a-f]{8}$/);
    expect(mergeWeek({ items: [{ id: 'x' }], verdicts: { x: { verdict: 'none' } }, checkedAt: '2026-12-21' }, { items: [{ id: 'x' }, { id: 'y' }], verdicts: {}, checkedAt: '2026-12-24' })).toMatchObject({ items: [{ id: 'x' }, { id: 'y' }], verdicts: { x: { verdict: 'none' } }, firstCheckedAt: '2026-12-21', checkedAt: '2026-12-24' });
  });

  test("the run's verdicts: a tutorial answers a buyer question, a topic without one is proposed first", () => {
    const items = [{ id: 'w01-aaaaaaaa' }, { id: 'w04-bbbbbbbb' }];
    expect(checkVerdicts([{ item: 'w01-aaaaaaaa', verdict: 'explainer', note: 'A new rule.' }, { item: 'w04-bbbbbbbb', verdict: 'question', note: 'Viral.', question: 'Can an AI agent send my invoices?' }], { items, questionIds: ['q01'] })).toEqual([]);
    expect(checkVerdicts([{ item: 'w04-bbbbbbbb', verdict: 'tutorial', note: 'Viral.' }, { item: 'w04-bbbbbbbb', verdict: 'update', note: '' }, { item: 'w09-cccccccc', verdict: 'maybe', note: 'x' }], { items, questionIds: ['q01'] })).toEqual([
      'w04-bbbbbbbb: a tutorial answers a buyer question of the set (its id); a topic with none is proposed as a question first',
      'w04-bbbbbbbb: it has two verdicts',
      'w04-bbbbbbbb: say in a line why',
      'w04-bbbbbbbb: an update names the page it changes, in "route" (/blog/…)',
      'w09-cccccccc: no new item of this week has that id',
      'w09-cccccccc: the verdict is one of explainer, tutorial, update, question, none',
    ]);
  });
});

describe('the tool in the fixture', () => {
  test('evidence, write with --fetch, a first check, a week on, the verdicts and the report', () => {
    const { dir, env } = makeProject();
    const ev = JSON.parse(run(['watch', 'evidence', '--json'], { cwd: dir, env }).stdout);
    expect(ev).toMatchObject({ product: 'Wordbill', regions: ['US'], language: 'en', recordConfirmed: '2026-12-10', list: null, problems: null, max: 25 });
    expect(ev.buyers.map((b) => b.name)).toEqual(['The freelance translator']);
    expect(run(['watch', 'check'], { cwd: dir, env }).stderr).toMatch(/there is no watch list yet/);
    expect(JSON.parse(run(['history', '--json'], { cwd: dir, env }).stdout)).toMatchObject({ watchDue: false, watchListDue: true });

    const outside = { sources: [...LIST.sources, { kind: 'regulator', region: 'CZ', name: 'Czech office', address: 'https://urad.example/rss', why: 'x' }] };
    let r = run(['watch', 'write'], { cwd: dir, env, input: JSON.stringify(outside) });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('w05: its region, CZ, is not one the product is sold in (US): a law there does not apply to it');
    r = run(['watch', 'write', '--fetch'], { cwd: dir, env, input: JSON.stringify({ sources: [...LIST.sources, { kind: 'news', region: 'US', name: 'Gone', address: 'https://gone.example/feed', why: 'x' }] }) });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('w05 (https://gone.example/feed): it answers 404');
    r = run(['watch', 'write', '--fetch'], { cwd: dir, env, input: JSON.stringify(LIST) });
    expect(r.stdout.trim()).toBe('wrote discovery/watch.md: version 1, 4 source(s)');
    expect(readFileSync(join(dir, 'discovery', 'watch.md'), 'utf8')).toContain('| w03 | releases | global | XLIFF standard | https://xliff.example/news |');
    expect(JSON.parse(run(['history', '--json'], { cwd: dir, env }).stdout)).toMatchObject({ watchDue: true, watchListDue: false });

    // The first check notes what each source shows; nothing is new.
    expect(run(['watch', 'check'], { cwd: dir, env }).stdout.trim()).toBe(['checked 4 source(s): 0 new item(s), 0 urgent', '4 source(s) read for the first time: what they show now is noted, nothing counts as new'].join('\n'));
    expect(JSON.parse(run(['history', '--json'], { cwd: dir, env }).stdout).watchDue).toBe(false);
    run(['report'], { cwd: dir, env });
    let report = readFileSync(join(dir, '.discovery-harness', 'history', '2026-W51', 'report.md'), 'utf8');
    expect(report).toContain('## News in your field');
    expect(report).toContain("Read for the first time: Revenue Office, Federal Notices, XLIFF standard, Translators' Weekly.");

    // A week on, each source shows one item more.
    const replay = tempDir('dsh-replay-');
    cpSync(join(FIXTURE, 'recordings'), replay, { recursive: true });
    copyFileSync(join(FIXTURE, 'recordings', 'later', 'watch-later.json'), join(replay, '0-watch-later.json'));
    const env2 = { ...env, DISCOVERY_HARNESS_REPLAY: replay, DISCOVERY_HARNESS_TODAY: '2026-12-24' };
    expect(run(['watch', 'check'], { cwd: dir, env: env2 }).stdout.trim()).toBe('checked 4 source(s): 4 new item(s), 2 urgent');
    const week = JSON.parse(readFileSync(join(dir, '.discovery-harness', 'history', '2026-W52', 'watch.json'), 'utf8'));
    expect(week.items.map((i) => [i.source, i.title, i.due, i.urgent, i.read])).toEqual([
      ['w01', 'New reporting rule for payments to freelancers', '2027-01-31', true, 'read'],
      ['w02', 'Notice 2026-131: reporting payments to independent contractors', '2027-02-01', true, 'read'],
      ['w03', 'XLIFF 2.2 approved as a standard', null, false, null],
      ['w04', 'An AI agent that sends invoices goes viral', null, false, null],
    ]);
    // A second check the same week adds nothing and keeps what was found.
    expect(run(['watch', 'check'], { cwd: dir, env: env2 }).stdout.trim()).toBe('checked 4 source(s): 0 new item(s), 0 urgent');
    expect(JSON.parse(readFileSync(join(dir, '.discovery-harness', 'history', '2026-W52', 'watch.json'), 'utf8')).items).toHaveLength(4);

    const [rule, notice, xliff, viral] = week.items.map((i) => i.id);
    r = run(['watch', 'save'], { cwd: dir, env: env2, input: JSON.stringify([{ item: viral, verdict: 'tutorial', note: 'Everyone talks about it.' }]) });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('a topic with none is proposed as a question first');
    const verdicts = [
      { item: rule, verdict: 'explainer', note: 'A new duty for the agencies that pay translators, from 31 January.' },
      { item: notice, verdict: 'none', note: 'The same rule as the revenue office announced.' },
      { item: xliff, verdict: 'update', note: 'The XLIFF page names 2.1 as the newest version.', route: '/features/word-counts' },
      { item: viral, verdict: 'question', note: 'Buyers may ask it; no question of the set covers it.', question: 'Can an AI agent send my translation invoices for me?' },
    ];
    expect(run(['watch', 'save'], { cwd: dir, env: env2, input: JSON.stringify(verdicts) }).stdout.trim()).toBe('saved 4 verdict(s): 1 explainer, 0 tutorial, 1 update, 1 question, 1 none');
    const show = JSON.parse(run(['watch', 'show', '--json'], { cwd: dir, env: env2 }).stdout);
    expect(show.items.map((i) => i.verdict.verdict)).toEqual(['explainer', 'none', 'update', 'question']);
    expect(show.sources.map((s) => s.check.new)).toEqual([1, 1, 1, 1]);

    run(['report'], { cwd: dir, env: env2 });
    report = readFileSync(join(dir, '.discovery-harness', 'history', '2026-W52', 'report.md'), 'utf8');
    expect(report).toContain('- Revenue Office published "New reporting rule for payments to freelancers" (https://revenue.example/news/freelancer-reporting), which sets 2027-01-31, 38 days from now. Read what it asks of you; the weekly run you type proposes an explainer of it.');
    expect(report).toContain('- Federal Notices published "Notice 2026-131: reporting payments to independent contractors" (https://notices.example/2026/131), which sets 2027-02-01, 39 days from now. Read what it asks of you.');
    expect(report).toContain('- From "An AI agent that sends invoices goes viral", the run proposes a new buyer question: "Can an AI agent send my translation invoices for me?"');
    expect(report).toContain('| XLIFF standard | [XLIFF 2.2 approved as a standard](https://xliff.example/news/2-2-final) | – | an update to a page: The XLIFF page names 2.1 as the newest version. |');
    expect(existsSync(join(dir, '.discovery-harness', 'watch', 'seen.json'))).toBe(true);
  });

  test('a source outside the regions after they change is left out, and the report says so', () => {
    const { dir, env } = makeProject();
    run(['watch', 'write'], { cwd: dir, env, input: JSON.stringify(LIST) });
    expect(run(['setup', '--yes', '--set', 'regions=CA'], { cwd: dir, env }).status).toBe(0);
    expect(run(['watch', 'check'], { cwd: dir, env }).stdout).toContain('left out, outside the regions: w01, w02, w04');
    run(['report'], { cwd: dir, env });
    expect(readFileSync(join(dir, '.discovery-harness', 'history', '2026-W51', 'report.md'), 'utf8')).toContain("Left out, outside your regions: Revenue Office, Federal Notices, Translators' Weekly.");
  });
});
