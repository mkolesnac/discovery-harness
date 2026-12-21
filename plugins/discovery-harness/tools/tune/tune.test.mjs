/**
 * tune: the evidence's signals and the tuning brief's rules (pure), then the tool in
 * the fixture: a title seen but not clicked, a page nobody links to, a quiet page
 * retired, a page whose facts changed refreshed, a page the product outgrew updated,
 * each fix checked live and measured.
 */
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, describe, expect, test } from 'vitest';

import { formatTuning, holdsWord, parseTuning, pageSlug, checkTuning } from '../../lib/tuning.mjs';
import { cleanup, DRAFT, FIXTURE, git, makeProject, run, tempDir } from '../../tests/helpers.mjs';
import { beforeAfter, checkPicks, linkSignals, pageEvidence, pageNumbers, pageSearches, quietLine, splitSignals, staleLines, titleSignals } from './tuneLib.mjs';

afterAll(cleanup);

const S = 'https://w.example';
const DEFAULTS_SPLIT = { splitMinImpressions: 100, splitMinShare: 0.1, splitMinFlips: 2, splitBothTop: 5 };
const week = (id, pages, queryPages = []) => ({ week: id, final: true, pages: pages.map(([p, impressions, clicks, position]) => ({ page: `${S}${p}`, impressions, clicks, position })), queryPages });

describe('the pure half', () => {
  test("a page's numbers and searches over some weeks", () => {
    const ws = [week('2026-W49', [['/a', 100, 2, 4]], [{ query: 'x', page: `${S}/a`, impressions: 60, clicks: 1, position: 3 }]), week('2026-W50', [['/a/', 300, 4, 8]], [{ query: 'x', page: `${S}/a`, impressions: 40, clicks: 1, position: 5 }, { query: 'y', page: `${S}/a`, impressions: 70, clicks: 0, position: 9 }])];
    expect(pageNumbers(ws, `${S}/a`)).toEqual({ impressions: 400, clicks: 6, ctr: 0.015, position: 7, weeks: 2, inAiAnswers: null });
    const withAi = [{ ...ws[0], generativeAi: { totals: {}, pages: [{ page: `${S}/a/`, impressions: 50, clicks: 1 }] } }, { ...ws[1], generativeAi: { error: 'failed' } }];
    expect(pageNumbers(withAi, `${S}/a`).inAiAnswers).toEqual({ impressions: 50, clicks: 1, weeks: 1 });
    expect(pageSearches(ws, `${S}/a`)).toEqual([{ query: 'x', impressions: 100, clicks: 2, position: 3.8 }, { query: 'y', impressions: 70, clicks: 0, position: 9 }]);
  });

  test('a split: two pages take turns for one search, and neither holds it', () => {
    const qp = (query, page, impressions, position) => ({ query, page: `${S}${page}`, impressions, clicks: 0, position });
    const routeOf = (u) => (u.startsWith(S) ? u.slice(S.length) || '/' : null);
    const turns = [[60, 20], [20, 60], [60, 20], [20, 60]].map(([a, b], i) => [`2026-W4${i + 1}`, { queryPages: [qp('minimum fee', '/a', a, 9), qp('minimum fee', '/b', b, 12), qp('other', '/a', 300, 3)] }]);
    const out = splitSignals(turns, routeOf);
    expect([...out.keys()].sort()).toEqual(['/a', '/b']);
    expect(out.get('/a')).toEqual(['Shares the search "minimum fee" with /b over the 4 weeks to Nov 1: 50.0% of its showings on the site here, 50.0% there, at places 9.0 and 12.0, and the page Google showed most changed 3 times.']);
    // Steady: the same page leads every week.
    expect(splitSignals(turns.map(([w], i) => [w, { queryPages: [qp('minimum fee', '/a', 60, 9), qp('minimum fee', '/b', 20 + i, 12)] }]), routeOf).size).toBe(0);
    // Both in the top five: Google shows both, which is fine.
    expect(splitSignals(turns.map(([w, s]) => [w, { queryPages: s.queryPages.map((r) => ({ ...r, position: 3 })) }]), routeOf).size).toBe(0);
    // Too few showings, or a second page with a sliver of them.
    expect(splitSignals(turns.slice(0, 1), routeOf).size).toBe(0);
    expect(splitSignals(turns.map(([w, s], i) => [w, { queryPages: [qp('minimum fee', '/a', 200, 9), qp('minimum fee', '/b', i % 2 ? 210 : 5, 12)] }]), routeOf, { ...DEFAULTS_SPLIT, splitMinShare: 0.6 }).size).toBe(0);
    // A split may be fixed by a retire (merge and redirect) without a retire signal of its own.
    const ev = [{ route: '/b', tuned: null, signals: [{ kind: 'split', why: out.get('/b') }] }];
    expect(checkPicks([{ route: '/b', kind: 'retire' }], ev)).toEqual([]);
    expect(checkPicks([{ route: '/b', kind: 'title' }], ev)).toEqual(["pick 1: the week's evidence gives /b no reason to change its title"]);
  });

  test("a title signal: on Google's first page, clicked at less than half its peers' rate", () => {
    const n = (impressions, clicks, position) => ({ impressions, clicks, ctr: clicks / impressions, position });
    const numbers = new Map([['/', n(1000, 50, 3)], ['/a', n(500, 20, 6)], ['/b', n(400, 2, 7)], ['/c', n(400, 0, 20)], ['/d', n(50, 0, 5)]]);
    const out = titleSignals(numbers, { period: 'the 4 weeks to Dec 13' });
    expect([...out.keys()]).toEqual(['/b']);
    expect(out.get('/b')).toBe("Shown 400 times in Google over the 4 weeks to Dec 13 at place 7 on average, and clicked 0.5% of the time; the site's 3 other pages at places 1 to 10 were clicked 4.5% of the time.");
    // With one peer there is nothing to compare.
    expect(titleSignals(new Map([['/', n(1000, 50, 3)], ['/b', n(400, 2, 7)]]), { period: 'p' }).size).toBe(0);
  });

  test('link signals: a page nobody links to, and the links its brief asked for', () => {
    const pages = [{ route: '/', links: ['/', '/a'] }, { route: '/a', links: ['/'] }, { route: '/b', links: [] }];
    const out = linkSignals(pages, [{ route: '/a', links: { to: ['/b'], from: ['/'] } }, { route: '/b', links: { to: [], from: ['/a'] } }]);
    expect(Object.fromEntries(out)).toEqual({
      '/a': ['Its brief asks it to link to /b, and it does not.'],
      '/b': ['No other page of the site links to it.', 'Its brief asks /a to link to it, and that page does not.'],
    });
  });

  test("what no longer holds of a brief's page", () => {
    const brief = { questionId: 'q02', claims: [{ text: 'It costs $12 a month.', fact: 'What it does' }, { text: 'Agencies want counts.', source: { url: 'https://f.example', read: '2026-12-01' } }], unique: [{ text: 'It does X.', fact: 'Gone section' }] };
    expect(staleLines(brief, { factSections: { 'What it does': 'Costs $14 a month.' }, retired: ['q02'], sourceProblems: ['the source https://f.example answers 404'] })).toEqual([
      'It says "It costs $12 a month.", and the product record\'s "What it does" no longer holds 12.',
      'It says "It does X.", resting on the product record\'s "Gone section", which the record no longer has.',
      'The buyer question it answers (q02) was retired from the question set.',
      'Its source: the source https://f.example answers 404.',
    ]);
  });

  test('a page not reviewed in a year is offered for a refresh', () => {
    const brief = { written: '2025-12-01', refreshed: null, claims: [], unique: [] };
    const ctx = { factSections: {}, today: '2026-12-20', reviewMaxDays: 365 };
    expect(staleLines(brief, ctx)).toEqual(['It was last reviewed on 2025-12-01, over 365 days ago: its author reads it again and its facts and sources are checked.']);
    expect(staleLines({ ...brief, refreshed: '2026-06-01' }, ctx)).toEqual([]);
    expect(staleLines(brief, { factSections: {} })).toEqual([]);
  });

  test('a quiet page: long in the sitemap, never shown, no answer naming the product', () => {
    const ws = Array.from({ length: 8 }, (_, i) => `2026-W${43 + i}`);
    const base = { liveSince: '2026-W40', week: '2026-W51', searchWeeks: ws, impressions: 0 };
    expect(quietLine(base)).toBe('In the sitemap since 2026-W40 and shown in Google not once over the 8 weeks to Dec 13.');
    expect(quietLine({ ...base, liveSince: '2026-W48' })).toBeNull();
    expect(quietLine({ ...base, impressions: 3 })).toBeNull();
    expect(quietLine({ ...base, searchWeeks: ws.slice(2) })).toBeNull();
    expect(quietLine({ ...base, answers: [{ mentioned: false, citesPage: true }] })).toBeNull();
  });

  test('the picks: a signal of their kind, the cap, a page tuned lately', () => {
    const ev = pageEvidence({
      pages: [{ route: '/', links: [] }, { route: '/a', links: [] }, { route: '/b', links: [] }],
      numbers: new Map(),
      searches: new Map(),
      briefs: [],
      stale: new Map(),
      quiet: new Map([['/a', 'quiet']]),
      titles: new Map([['/b', 'seen, not clicked']]),
      links: new Map(),
      tunings: [{ route: '/', kind: 'links', written: '2026-12-01' }],
      today: '2026-12-17',
    });
    expect(ev.map((e) => [e.route, e.signals.map((s) => s.kind), e.tuned])).toEqual([['/', [], { on: '2026-12-01', kind: 'links', again: '2027-01-26' }], ['/a', ['retire'], null], ['/b', ['title'], null]]);
    expect(checkPicks([{ route: '/a', kind: 'retire' }, { route: '/b', kind: 'title' }], ev)).toEqual([]);
    expect(checkPicks([{ route: '/a', kind: 'title' }, { route: '/', kind: 'links' }, { route: '/z', kind: 'links' }, { route: '/b', kind: 'rewrite' }], ev, { writtenThisWeek: 1 })).toEqual([
      '4 pick(s) and 1 brief(s) written this week; a week takes 3 fixes at most',
      'pick 1: the week\'s evidence gives /a no reason to change its title',
      'pick 2: / was tuned on 2026-12-01; it may be tuned again from 2027-01-26',
      'pick 3: /z is not a page of the site',
      'pick 4: "rewrite" is none of title, links, retire, refresh, update',
    ]);
  });

  test('before and after a fix: too early, then judged, noise aside', () => {
    const byWeek = new Map(Array.from({ length: 10 }, (_, i) => {
      const id = `2026-W${41 + i}`;
      return [id, week(id, [['/a', 100, i < 5 ? 2 : 6, 5]])];
    }));
    expect(beforeAfter(byWeek, `${S}/a`, '2026-W46', '2026-W48')).toMatchObject({ before: { clicks: 8 }, after: { clicks: 18 }, weeksAfter: 3, state: 'too early' });
    expect(beforeAfter(byWeek, `${S}/a`, '2026-W46', '2026-W50')).toMatchObject({ before: { clicks: 8, impressions: 400 }, after: { clicks: 24 }, state: 'up' });
    expect(beforeAfter(byWeek, `${S}/a`, '2026-W46', '2026-W50', { noise: 20 }).state).toBe('noise');
  });

  const FACTS = { 'What it does': '- Counts the words of each source file: .docx, .xliff and .txt.\n- Costs $12 a month.' };
  const pick = { route: '/features/word-counts', kind: 'title', why: ['Shown 1,329 times.'], searches: [{ query: 'word count invoice', impressions: 883, clicks: 45, position: 4.1 }], now: { title: 'Word counts | Wordbill', description: 'Old.' } };
  const ctx = { factSections: FACTS, product: 'Wordbill', pick, page: { title: 'Word counts | Wordbill', h1: 'Every invoice with its word count' }, pages: new Map([['/features/word-counts', { links: [] }], ['/pricing', { links: ['/features/word-counts'], title: 'Pricing', h1: 'One plan, $12 a month' }]]), briefs: new Map(), tunings: [], today: '2026-12-17' };
  const TITLE = { route: '/features/word-counts', kind: 'title', title: 'Word counts on every invoice: .docx, .xliff, .txt', description: 'Wordbill counts the source words and puts the count on the invoice, for $12 a month.', claims: [{ text: 'Counts the words of each source file: .docx, .xliff and .txt.', fact: 'What it does' }, { text: 'Costs $12 a month.', fact: 'What it does' }] };

  test("a title fix's rules", () => {
    expect(checkTuning(TITLE, ctx)).toEqual([]);
    expect(holdsWord('Word counts on every invoice', 'count')).toBe(true);
    const bad = { ...TITLE, title: 'The best tool for translators, rated 4.9 out of 5 by all who use it', description: 'Only $9 a month.', claims: [{ text: 'It is the best.', page: '2026-12-17' }] };
    expect(checkTuning(bad, { ...ctx, pick: null, tunings: [{ route: '/features/word-counts', written: '2026-11-20' }] })).toEqual([
      '/features/word-counts was not picked for "title" this week: `tune save` picks it from the week\'s evidence first',
      '/features/word-counts was tuned on 2026-11-20; a page is tuned once in 8 weeks, so the change can be judged first',
      'the title is 67 characters; Google shows about 60',
      'the title or description states 4.9, which no claim holds',
      'the title or description states 5, which no claim holds',
      'the title or description states 9, which no claim holds',
      'a title or description states no rating and quotes no one',
    ]);
    expect(checkTuning({ ...TITLE, title: 'Invoices for translators' }, ctx)).toEqual(['the title does not hold "word", a word of "word count invoice", the search the page shows for most', 'the title does not hold "count", a word of "word count invoice", the search the page shows for most']);
  });

  test("a links fix's and a retire's rules", () => {
    const links = { route: '/features/word-counts', kind: 'links', links: [{ from: '/pricing', text: 'what is counted', to: '/features/word-counts', why: 'Buyers ask which files count.' }, { from: '/features/word-counts', text: 'one plan, $12 a month', to: '/pricing', why: 'The next question is price.' }] };
    const lctx = { ...ctx, pick: { ...pick, kind: 'links' } };
    expect(checkTuning(links, lctx)).toEqual(['link 1: /pricing links to /features/word-counts already']);
    expect(checkTuning({ ...links, links: [{ from: '/pricing', text: '3 ways', to: '/nowhere', why: 'For 2 reasons.' }] }, lctx)).toEqual(['link 1: /nowhere is not a page of the site', 'link 1: it neither starts nor ends at /features/word-counts, the page the brief tunes', 'link 1: the link\'s words state 3, which /nowhere\'s title and heading do not', "link 1: its why states a number; the brief's numbers are the evidence's"]);
    const retire = { route: '/features/word-counts', kind: 'retire', redirect: { to: '/pricing', why: 'The pricing page answers what it did.' } };
    expect(checkTuning(retire, { ...ctx, pick: { ...pick, kind: 'retire' } })).toEqual([]);
    expect(checkTuning({ ...retire, route: '/', redirect: { to: '/', why: '' } }, { ...ctx, pick: { ...pick, kind: 'retire' } })).toEqual(['the homepage is never retired', 'a page does not redirect to itself', '/ is not a page of the site', 'the brief says not why its page goes to that one']);
  });

  const UPDATE = {
    route: '/features/word-counts',
    kind: 'update',
    edits: [
      { now: 'Wordbill counts the source words and attaches the count.', to: 'Wordbill counts the source words of .docx, .xliff and .txt files and attaches the count.', why: 'The page names no format, and buyers ask which files count.', fact: 'What it does' },
      { after: 'Every invoice with its word count', to: 'Agencies expect the word count on the invoice.', why: 'It says why the count is there.', source: { url: 'https://translatorsforum.example/t/minimum-fees', read: '2026-12-17' } },
    ],
  };
  const PAGE_TEXT = 'Every invoice with its word count Wordbill counts the source words and attaches the count.';

  test("an update's rules: the page's own words quoted, each edit on its basis", () => {
    const uctx = { ...ctx, pick: { ...pick, kind: 'update', why: [] }, pageText: PAGE_TEXT, tunings: [{ route: '/features/word-counts', written: '2026-12-10', kind: 'title' }] };
    // An update keeps a page true, so a fix a week before does not hold it back.
    expect(checkTuning(UPDATE, uctx)).toEqual([]);
    const bad = {
      ...UPDATE,
      edits: [
        { now: 'Wordbill counts every word.', to: 'Counts words for $9 a month, the best there is.', why: '', fact: 'What it does' },
        { now: 'x', after: 'y', to: '', why: 'w', fact: 'What it does' },
        { now: 'Wordbill counts the source words and attaches the count.', to: 'wordbill counts the source words and attaches the count.', why: 'w', fact: 'What it does' },
      ],
    };
    expect(checkTuning(bad, uctx)).toEqual([
      'edit 1: "Wordbill counts every word." is not on /features/word-counts as it reads today',
      'edit 1: it says not why',
      'edit 1: claim "Counts words for $9 a month, the best there is.": 9 is not in the record\'s "What it does"',
      'edit 1: it says "best", which only a sourced line may say',
      'edit 2: it says no new words',
      'edit 2: it either replaces the page\'s words ("now") or adds after them ("after")',
      'edit 2: "x" is not on /features/word-counts as it reads today',
      'edit 3: the new words are the ones the page has',
    ]);
    expect(checkTuning({ ...UPDATE, edits: Array(6).fill(UPDATE.edits[0]) }, uctx)).toContain('the brief holds 6 edits; one update holds 5 at most, and more is a page to rewrite from a brief');
    expect(checkTuning(UPDATE, { ...uctx, pageText: null })).toEqual(['/features/word-counts could not be read today: an update quotes the page\'s own words']);
    expect(checkPicks([{ route: '/a', kind: 'update' }, { route: '/a', kind: 'title' }], [{ route: '/a', tuned: { on: '2026-12-10', again: '2027-02-04' }, signals: [{ kind: 'title' }] }])).toEqual(['pick 2: /a was tuned on 2026-12-10; it may be tuned again from 2027-02-04']);
  });

  test('the form, written and read back', () => {
    const text = formatTuning(TITLE, { product: 'Wordbill', written: '2026-12-17', language: 'en', pick });
    expect(text).toContain('# Tune /features/word-counts: a new title and description\n\nTuning brief for a page of Wordbill\'s site, written 2026-12-17. Language: en.');
    expect(text).toContain('## Searches it shows for\n\n- word count invoice — 883 shown, 45 clicks, place 4.1');
    expect(text).toContain('## Now\n\n- Title: Word counts | Wordbill\n- Description: Old.');
    expect(parseTuning(text)).toMatchObject({ route: '/features/word-counts', kind: 'title', written: '2026-12-17', why: ['Shown 1,329 times.'], title: TITLE.title, description: TITLE.description });
    const l = parseTuning(formatTuning({ route: '/a', kind: 'links', links: [{ from: '/b', text: 'see a', to: '/a', why: 'Next question.' }] }, { product: 'W', written: '2026-12-17', language: 'en', pick: { why: ['x'] } }));
    expect(l.links).toEqual([{ from: '/b', text: 'see a', to: '/a', why: 'Next question.' }]);
    expect(parseTuning(formatTuning({ route: '/a', kind: 'retire', redirect: { to: '/', why: 'It says the same.' } }, { product: 'W', written: '2026-12-17', language: 'en', pick: { why: ['x'] } })).redirect).toEqual({ to: '/', why: 'It says the same.' });
    expect(pageSlug('/')).toBe('home');
    const u = formatTuning(UPDATE, { product: 'W', written: '2026-12-17', language: 'en', pick: { why: ['x'] } });
    expect(u).toContain('1. Replace "Wordbill counts the source words and attaches the count." with: Wordbill counts the source words of .docx, .xliff and .txt files and attaches the count. [fact: What it does]\n   Why: The page names no format, and buyers ask which files count.');
    expect(parseTuning(u).edits).toEqual(UPDATE.edits.map((e) => ({ now: null, after: null, ...e })));
  });
});

const BRIEF = JSON.parse(readFileSync(join(FIXTURE, 'brief.json'), 'utf8'));
const later = (env, today, replay) => ({ ...env, DISCOVERY_HARNESS_TODAY: today, ...(replay ? { DISCOVERY_HARNESS_REPLAY: replay } : {}) });

/** The fixture's recordings, with some pages served otherwise. */
function replayWith(extra) {
  const dir = tempDir('dsh-replay-');
  cpSync(join(FIXTURE, 'recordings'), dir, { recursive: true });
  writeFileSync(join(dir, '0-tuned.json'), JSON.stringify(extra));
  return dir;
}

describe('run in the fixture', () => {
  test('a title seen but not clicked, and a page nobody links to: evidence, picks, briefs, branch, live, measured', () => {
    const { dir, env, ctx } = makeProject();
    for (const t of ['search-data', 'index-status', 'ai-check']) run([t], { cwd: dir, env });
    const ev = JSON.parse(run(['tune'], { cwd: dir, env }).stdout);
    expect(ev.pagesFrom).toBe('the live site');
    expect(ev.cap).toMatchObject({ max: 3, writtenThisWeek: 0, repeatWeeks: 8 });
    const wc = ev.pages.find((p) => p.route === '/features/word-counts');
    expect(wc.signals.map((s) => s.kind)).toEqual(['title']);
    expect(wc.links).toEqual(['/', '/pricing']);
    expect(ev.pages.find((p) => p.route === '/blog/minimum-fees').signals).toEqual([{ kind: 'links', why: ['No other page of the site links to it.'] }]);
    expect(run(['history', '--json'], { cwd: dir, env }).stdout).toContain('"tuningDue": false');

    // A title pick needs a title signal.
    expect(run(['tune', 'save'], { cwd: dir, env, input: JSON.stringify([{ route: '/pricing', kind: 'title' }]) }).stderr).toContain("the week's evidence gives /pricing no reason to change its title");
    expect(run(['tune', 'save'], { cwd: dir, env, input: JSON.stringify([{ route: '/features/word-counts', kind: 'title' }, { route: '/blog/minimum-fees', kind: 'links' }]) }).stdout.trim()).toBe('saved 2 tuning pick(s) for 2026-W51');

    const title = { route: '/features/word-counts', kind: 'title', title: 'Word count on every invoice: .docx, .xliff, .txt', description: 'Wordbill counts the source words and attaches the count to each invoice.', claims: [{ text: 'Counts the words of each source file: .docx, .xliff and .txt.', fact: 'What it does' }, { text: 'Sends a dated invoice with the word count attached.', fact: 'What it does' }] };
    expect(run(['tune', 'write'], { cwd: dir, env, input: JSON.stringify({ ...title, title: 'Wordbill, from $9' }) }).stderr).toContain('the title or description states 9, which no claim holds');
    expect(run(['tune', 'write'], { cwd: dir, env, input: JSON.stringify(title) }).stdout.trim()).toBe('wrote the tuning brief for /features/word-counts (discovery/tuning/word-counts-2026-12-17.md)');
    const text = readFileSync(join(dir, 'discovery/tuning/word-counts-2026-12-17.md'), 'utf8');
    expect(text).toContain("- Shown 1,329 times in Google over the 4 weeks to Dec 13 at place 7.9 on average, and clicked 1.2% of the time; the site's 3 other pages at places 1 to 10 were clicked 4.5% of the time.");
    expect(text).toContain('- Title: Word counts for .docx, .xliff and .txt | Wordbill');
    const links = { route: '/blog/minimum-fees', kind: 'links', links: [{ from: '/blog/invoice-per-word', text: 'minimum fees for small jobs', to: '/blog/minimum-fees', why: 'A reader billing per word asks next what to do when a job is small.' }] };
    expect(run(['tune', 'write'], { cwd: dir, env, input: JSON.stringify(links) }).status).toBe(0);
    expect(run(['tune', 'write'], { cwd: dir, env, input: JSON.stringify({ ...links, links: [] }) }).stderr).toContain('/blog/minimum-fees was tuned on 2026-12-17');

    expect(run(['tune', 'draft-branch', 'word-counts-2026-12-17'], { cwd: dir, env }).stdout).toMatch(/^put the tuning brief on discovery\/tune-word-counts-2026-12-17 \([0-9a-f]{7}\)/);
    expect(git(['show', 'discovery/tune-word-counts-2026-12-17:discovery/tuning/word-counts-2026-12-17.md'], dir)).toBe(text.trim());
    expect(git(['branch', '--show-current'], dir)).toBe('main');

    // Not live yet, then live a week later.
    expect(run(['tune', 'check'], { cwd: dir, env }).stdout).toContain('/features/word-counts (title): not live, the page\'s title is still "Word counts for .docx, .xliff and .txt | Wordbill"');
    const site = (path, t, extra = '') => ({ match: { method: 'GET', url: `https://wordbill.example${path}` }, status: 200, body: `<!doctype html><html><head><title>${t}</title></head><body><main><h1>x</h1>${extra}</main></body></html>` });
    const replay = replayWith([site('/features/word-counts', title.title), site('/blog/invoice-per-word', 'How to invoice per word | Wordbill', '<a href="/blog/minimum-fees">minimum fees for small jobs</a>')]);
    const next = later(env, '2026-12-24', replay);
    expect(run(['tune', 'check'], { cwd: dir, env: next }).stdout.trim().split('\n')).toEqual(['/blog/minimum-fees (links): live, all 1 links are in place', '/features/word-counts (title): live, the new title is served']);
    expect(JSON.parse(run(['tune', 'list', '--json'], { cwd: dir, env: next }).stdout).map((t) => [t.slug, t.live])).toEqual([['minimum-fees-2026-12-17', true], ['word-counts-2026-12-17', true]]);
    const r = JSON.parse(run(['report', '--json'], { cwd: dir, env: next }).stdout);
    const report = readFileSync(r.path, 'utf8');
    expect(report).toContain('## Tuning');
    expect(report).toMatch(/\| \/features\/word-counts \| new title and description \| 2026-12-17 \| since 2026-W52 \| 1,006, – \| 12, – \| 1\.2%, – \| too early: 0 of 4 weeks after \|/);
    expect(ctx).toBeTruthy();
  });

  test('a quiet page retired with a redirect, and a page whose facts changed refreshed', () => {
    const { dir, env, ctx } = makeProject();
    for (const t of ['search-data', 'index-status', 'ai-check']) run([t], { cwd: dir, env });
    // The site was in Google's index long before: an index take of 2026-W42 lists every page.
    const h = join(ctx.stateDir, 'history');
    mkdirSync(join(h, '2026-W42'), { recursive: true });
    cpSync(join(h, '2026-W51', 'index.json'), join(h, '2026-W42', 'index.json'));
    // A page brief for the minimum-fees article, resting on the price; then the price changes.
    const brief = { ...BRIEF, route: '/blog/minimum-fees', claims: [...BRIEF.claims, { text: 'Wordbill costs $12 a month.', fact: 'What it does' }] };
    expect(run(['brief', 'write'], { cwd: dir, env, input: JSON.stringify(brief) }).status).toBe(0);
    const record = join(dir, 'discovery/product.md');
    writeFileSync(record, readFileSync(record, 'utf8').replace('$12 a month, or $120 a year', '$14 a month, or $140 a year'));

    const ev = JSON.parse(run(['tune'], { cwd: dir, env }).stdout);
    const about = ev.pages.find((p) => p.route === '/about');
    expect(about.signals).toContainEqual({ kind: 'retire', why: ['In the sitemap since 2026-W42 and shown in Google not once over the 8 weeks to Dec 13.'] });
    const fees = ev.pages.find((p) => p.route === '/blog/minimum-fees');
    expect(fees.brief).toBe('minimum-fees');
    expect(fees.signals.find((s) => s.kind === 'refresh').why).toEqual(['It says "Wordbill costs $12 a month.", and the product record\'s "What it does" no longer holds 12.']);

    expect(run(['tune', 'save'], { cwd: dir, env, input: JSON.stringify([{ route: '/about', kind: 'retire' }, { route: '/blog/minimum-fees', kind: 'refresh' }]) }).status).toBe(0);
    expect(run(['tune', 'write'], { cwd: dir, env, input: JSON.stringify({ route: '/about', kind: 'retire', redirect: { to: '/', why: 'The homepage says who makes Wordbill.' } }) }).status).toBe(0);
    expect(run(['tune', 'write'], { cwd: dir, env, input: JSON.stringify({ route: '/blog/minimum-fees', kind: 'refresh', brief: 'minimum-fees' }) }).status).toBe(0);

    // The refresh: the brief written again from the record as it stands, then its draft, on one branch.
    const draft = join(tempDir(), 'draft.md');
    writeFileSync(draft, `${DRAFT}\nWordbill costs $14 a month.\n`);
    expect(run(['tune', 'draft-branch', 'minimum-fees-2026-12-17', '--draft', draft], { cwd: dir, env }).stderr).toContain('the page brief minimum-fees was not refreshed since 2026-12-17');
    const fresh = { ...brief, claims: [...BRIEF.claims, { text: 'Wordbill costs $14 a month.', fact: 'What it does' }] };
    expect(run(['brief', 'write', '--refresh'], { cwd: dir, env, input: JSON.stringify(fresh) }).stdout.trim()).toBe('refreshed the brief for /blog/minimum-fees (discovery/briefs/minimum-fees.md)');
    expect(run(['tune', 'draft-branch', 'minimum-fees-2026-12-17', '--draft', draft], { cwd: dir, env }).stdout).toMatch(/^put the tuning brief, the refreshed brief and the draft on discovery\/tune-minimum-fees-2026-12-17/);
    expect(git(['show', 'discovery/tune-minimum-fees-2026-12-17:discovery/drafts/minimum-fees.md'], dir)).toContain('$14 a month');

    // Four weeks on: the redirect is not in place and the refresh not merged, so both need the owner.
    const r1 = JSON.parse(run(['report', '--json'], { cwd: dir, env: later(env, '2027-01-14') }).stdout);
    expect(r1.needsYou).toEqual(expect.arrayContaining([expect.stringContaining('The brief to retire /about (a redirect to /) was written on 2026-12-17'), expect.stringContaining('The refresh of /blog/minimum-fees was written on 2026-12-17')]));

    // The redirect goes up and the branch is merged: both live.
    const replay = replayWith([{ match: { method: 'GET', url: 'https://wordbill.example/about' }, status: 301, location: 'https://wordbill.example/', body: '' }]);
    // The owner merges the branch, which brings the briefs that were waiting in the working tree.
    for (const f of ['discovery/briefs/minimum-fees.md', 'discovery/tuning/minimum-fees-2026-12-17.md']) rmSync(join(dir, f));
    git(['merge', '-q', '--no-ff', '-m', 'merge', 'discovery/tune-minimum-fees-2026-12-17'], dir);
    expect(run(['tune', 'check'], { cwd: dir, env: later(env, '2027-01-14', replay) }).stdout.trim().split('\n').sort()).toEqual(['/about (retire): live, it redirects to /', '/blog/minimum-fees (refresh): live, its branch is merged']);
  });

  test('a feature changed: the page that describes it is updated, quoted from the page as it reads today, and live once its new words are', () => {
    const { dir, env } = makeProject();
    const ev = JSON.parse(run(['tune'], { cwd: dir, env }).stdout);
    expect(ev.changes).toEqual([]);
    expect(run(['tune', 'save'], { cwd: dir, env, input: JSON.stringify([{ route: '/blog/minimum-fees', kind: 'links' }]) }).status).toBe(0);
    expect(run(['tune', 'save', '--add'], { cwd: dir, env, input: JSON.stringify([{ route: '/features/word-counts', kind: 'update' }]) }).stdout.trim()).toBe('saved 1 tuning pick(s) for 2026-W51, beside 1 kept already');
    const update = { route: '/features/word-counts', kind: 'update', edits: [{ now: 'Wordbill counts the source words and attaches the count.', to: 'Wordbill counts the source words of .docx, .xliff and .txt files and attaches the count.', why: 'The page names no format, and buyers ask which files count.', fact: 'What it does' }] };
    expect(run(['tune', 'write'], { cwd: dir, env, input: JSON.stringify({ ...update, edits: [{ ...update.edits[0], now: 'Wordbill counts words.' }] }) }).stderr).toContain('"Wordbill counts words." is not on /features/word-counts as it reads today');
    expect(run(['tune', 'write'], { cwd: dir, env, input: JSON.stringify(update) }).stdout.trim()).toBe('wrote the tuning brief for /features/word-counts (discovery/tuning/word-counts-update-2026-12-17.md)');
    const text = readFileSync(join(dir, 'discovery/tuning/word-counts-update-2026-12-17.md'), 'utf8');
    expect(text).toContain('# Tune /features/word-counts: update what it says');
    expect(text).toContain("- The page was read against the product record and the app's changes");
    expect(run(['tune', 'draft-branch', 'word-counts-update-2026-12-17'], { cwd: dir, env }).stdout).toMatch(/^put the tuning brief on discovery\/tune-word-counts-update-2026-12-17/);
    expect(run(['tune', 'check'], { cwd: dir, env }).stdout).toContain('/features/word-counts (update): not live, 0 of 1 edits are on the page');
    const served = { match: { method: 'GET', url: 'https://wordbill.example/features/word-counts' }, status: 200, body: `<!doctype html><html><head><title>Word counts</title></head><body><main><h1>Every invoice with its word count</h1><p>${update.edits[0].to}</p></main></body></html>` };
    expect(run(['tune', 'check'], { cwd: dir, env: later(env, '2026-12-24', replayWith([served])) }).stdout).toContain('/features/word-counts (update): live, all 1 edits are on the page');
  });

  test('before launch, the pages and their links come from the source folder', () => {
    const { dir, env } = makeProject({ searchConsole: false });
    const p = join(dir, 'discovery-harness.json');
    writeFileSync(p, JSON.stringify({ ...JSON.parse(readFileSync(p, 'utf8')), siteUrl: null, searchConsole: { property: null } }));
    const ev = JSON.parse(run(['tune'], { cwd: dir, env }).stdout);
    expect(ev.pagesFrom).toBe('the source folder');
    expect(ev.pages.every((x) => x.numbers === null && !x.signals.some((s) => s.kind === 'title'))).toBe(true);
  });
});
