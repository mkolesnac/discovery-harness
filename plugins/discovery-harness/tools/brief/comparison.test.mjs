/**
 * Comparison pages (part 4): the brief's comparison section written and read back, its
 * rules against the competitor's record, a page's dates and ranking words; then in the
 * fixture: write, the weekly cap, a stale page after its competitor's page changed, and
 * the refresh.
 */
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, describe, expect, test } from 'vitest';

import { checkPage, formatBrief, parseBrief } from '../../lib/brief.mjs';
import { checkComparison } from '../../lib/comparison.mjs';
import { FIXTURE, cleanup, git, makeProject, run, tempDir } from '../../tests/helpers.mjs';

afterAll(cleanup);

const BRIEF = JSON.parse(readFileSync(join(FIXTURE, 'comparison-brief.json'), 'utf8'));
const LEDGERLY = JSON.parse(readFileSync(join(FIXTURE, 'ledgerly.json'), 'utf8'));
const FACTS = {
  'In one paragraph': 'Wordbill is invoicing for freelance translators.',
  'What it does': "- Counts the words of each source file: .docx, .xliff and .txt.\n- Applies each client's per-word rate and minimum fee.\n- Costs $12 a month, or $120 a year.",
  'What it never does': '- It does not translate anything.',
};
const ctx = { factSections: FACTS, records: new Map([['ledgerly', { name: 'Ledgerly', lines: LEDGERLY.lines }]]), product: 'Wordbill', today: '2026-12-17', maxDays: 90, minRows: 3, comparisonsInWindow: 0, maxComparisons: 1, windowWeeks: 4 };
const PAGE = "# Wordbill or Ledgerly?\n\nWordbill counts the words of each source file: .docx, .xliff and .txt. Ledgerly does not count words; it sends hourly and fixed-price invoices. Ledgerly's plans start at $9 a month, Wordbill costs $12 a month, or $120 a year.\n\nWhat Ledgerly offers is as its own pages showed it on December 17, 2026. Each side is set out as its own pages say it, read on a named date, row by row on what a translator weighs.";

describe('the comparison section', () => {
  test('written and read back', () => {
    const b = parseBrief(formatBrief({ ...BRIEF, language: 'en' }, { product: 'Wordbill', written: '2026-12-17' }));
    expect(b.compare).toEqual(BRIEF.compare);
    expect(formatBrief({ ...BRIEF, language: 'en' }, { product: 'Wordbill', written: '2026-12-17' })).toContain('| Price | Costs $12 a month, or $120 a year. [fact: What it does] | Plans from $9 a month. [source: https://ledgerly.example/pricing, read 2026-12-17] | Ledgerly |');
  });

  test('the fixture comparison keeps the rules', () => {
    expect(checkComparison(BRIEF.compare, ctx)).toEqual([]);
  });

  test("both sides rest on their records, the competitor's lines are fresh, nothing ranks, and one row has the competitor ahead", () => {
    const [words, bills] = BRIEF.compare.rows;
    const c = {
      competitor: 'Ledgerly',
      kind: 'table',
      rows: [
        { ...words, ours: { text: 'The best word counts.', fact: 'What it does' } },
        { ...bills, theirs: { text: 'Hourly invoices only.', source: { url: 'https://ledgerly.example/features', read: '2026-12-17' } } },
        { what: 'Price', ours: { text: 'Costs $10 a month.', fact: 'What it does' }, theirs: { text: 'Plans from $9 a month.', source: { url: 'https://ledgerly.example/pricing', read: '2026-12-01' } }, ahead: 'product' },
        { what: 'Support', ours: { text: 'Email support.', source: { url: 'https://wordbill.example/help', read: '2026-12-17' } }, theirs: { text: 'Plans from $9 a month.', source: { url: 'https://ledgerly.example/pricing', read: '2026-12-17' } }, ahead: 'even' },
      ],
    };
    expect(checkComparison(c, ctx)).toEqual([
      'the comparison\'s kind "table" is none of vs, alternatives',
      "row 1 \"Word counts\": Wordbill's side ranks it above others; that needs a sourced line, not a fact",
      'row 2 "How it bills": Ledgerly\'s record has no line "Hourly invoices only." read at https://ledgerly.example/features',
      'row 3 "Price": claim "Costs $10 a month.": 10 is not in the record\'s "What it does"',
      'row 3 "Price": the record read that line on 2026-12-17, not 2026-12-01',
      "row 4 \"Support\": Wordbill's side rests on the product record",
      'no row has Ledgerly ahead: add the row where it is (its record, or Wordbill\'s "never does" lines), or say in "noRowAhead" why there is none',
    ]);
    expect(checkComparison({ ...BRIEF.compare, rows: BRIEF.compare.rows.slice(0, 2), competitor: 'Tallybook' }, ctx).slice(0, 2)).toEqual(['Tallybook has no competitor record: write it first (competitors write)', 'the comparison holds 2 row(s); it takes at least 3']);
    expect(checkComparison(BRIEF.compare, { ...ctx, today: '2027-04-01' })[0]).toBe('row 1 "Word counts": the line was read 105 days ago; read its page again first (at most 90 days)');
    expect(checkComparison(BRIEF.compare, { ...ctx, comparisonsInWindow: 1 })).toEqual(['1 comparison page(s) were briefed in the last 4 week(s), the ceiling (1)']);
  });

  test('a page names the date the competitor\'s lines were read, and ranks nothing no sourced line ranks', () => {
    const b = { ...BRIEF, language: 'en' };
    expect(checkPage(PAGE, b)).toEqual([]);
    expect(checkPage(PAGE.replace('17. 12. 2026', '').replace('on December 17, 2026', 'recently'), b)).toEqual(["the page does not say when Ledgerly's lines were read (2026-12-17): a comparison names the date of each"]);
    expect(checkPage(`${PAGE}\n\nWordbill is the best choice and the cheapest per word.`, b)).toEqual(['the page says "best", which no sourced line of the brief says', 'the page says "cheapest", which no sourced line of the brief says']);
    expect(checkPage(PAGE.replace('December 17, 2026', '17. prosince 2026'), { ...b, language: 'cs' })).toEqual([]);
  });
});

describe('run in the fixture', () => {
  const setUp = () => {
    const p = makeProject();
    run(['competitors', 'write'], { cwd: p.dir, env: p.env, input: JSON.stringify(LEDGERLY) });
    git(['add', '-A'], p.dir);
    git(['commit', '-q', '-m', 'Ledgerly record'], p.dir);
    return p;
  };

  test('write, the ceiling, check, and a draft with its dates on a branch', () => {
    const { dir, env } = setUp();
    const w = run(['brief', 'write'], { cwd: dir, env, input: JSON.stringify(BRIEF) });
    expect(w.stderr).toBe('');
    expect(w.stdout.trim()).toBe('wrote the brief for /blog/wordbill-vs-ledgerly (discovery/briefs/wordbill-vs-ledgerly.md)');
    const second = run(['brief', 'write'], { cwd: dir, env, input: JSON.stringify({ ...BRIEF, route: '/blog/ledgerly-alternatives', compare: { ...BRIEF.compare, kind: 'alternatives' } }) });
    expect(second.status).toBe(1);
    expect(second.stderr).toContain('1 comparison page(s) were briefed in the last 4 week(s), the ceiling (1)');
    expect(run(['brief-check', 'wordbill-vs-ledgerly', '--fetch'], { cwd: dir, env }).stdout.trim()).toBe('ok');

    const page = join(tempDir(), 'draft.md');
    writeFileSync(page, PAGE.replace(' on December 17, 2026', ''));
    const refused = run(['brief', 'draft-branch', 'wordbill-vs-ledgerly', '--draft', page], { cwd: dir, env });
    expect(refused.status).toBe(1);
    expect(refused.stderr).toContain("the page does not say when Ledgerly's lines were read (2026-12-17)");
    writeFileSync(page, PAGE);
    expect(run(['brief', 'draft-branch', 'wordbill-vs-ledgerly', '--draft', page], { cwd: dir, env }).stdout).toMatch(/^put the brief and the draft on discovery\/page-wordbill-vs-ledgerly/);
    expect(JSON.parse(run(['brief', 'list', '--json'], { cwd: dir, env }).stdout)[0].comparison).toEqual({ competitor: 'Ledgerly', kind: 'vs', stale: false, reasons: [] });
  });

  test("a competitor's page changes: the page needs a refresh, the record is read again, the brief and draft are refreshed", () => {
    const { dir, env } = setUp();
    run(['brief', 'write'], { cwd: dir, env, input: JSON.stringify(BRIEF) });
    const replay = tempDir('dsh-replay-');
    cpSync(join(FIXTURE, 'recordings'), replay, { recursive: true });
    const priced = JSON.parse(readFileSync(join(replay, 'competitor-pages.json'), 'utf8')).find((p) => p.match.url.endsWith('/pricing'));
    writeFileSync(join(replay, '0-changed.json'), JSON.stringify([{ ...priced, body: priced.body.replace('$9', '$11') }]));
    const later = { ...env, DISCOVERY_HARNESS_REPLAY: replay, DISCOVERY_HARNESS_TODAY: '2026-12-24' };
    run(['competitors', 'check'], { cwd: dir, env: later });
    expect(JSON.parse(run(['brief', 'list', '--json'], { cwd: dir, env: later }).stdout)[0].comparison).toMatchObject({ stale: true, reasons: ['"Plans from $9 a month.": its page no longer holds 9'] });

    // The run reads the page again and writes the record with the new line.
    const reread = { ...LEDGERLY, lines: LEDGERLY.lines.map((l) => (l.section === 'Prices' ? { ...l, text: 'Plans from $11 a month.', source: { ...l.source, read: '2026-12-24' } } : l)) };
    expect(run(['competitors', 'write', '--fetch'], { cwd: dir, env: later, input: JSON.stringify(reread) }).status).toBe(0);
    expect(JSON.parse(run(['brief', 'list', '--json'], { cwd: dir, env: later }).stdout)[0].comparison.reasons).toEqual(['the record no longer says "Plans from $9 a month."', '"Plans from $9 a month.": its page no longer holds 9']);

    const rows = BRIEF.compare.rows.map((r) => (r.what === 'Price' ? { ...r, theirs: { text: 'Plans from $11 a month.', source: { url: 'https://ledgerly.example/pricing', read: '2026-12-24' } } } : r));
    const refreshed = { ...BRIEF, compare: { ...BRIEF.compare, rows } };
    expect(run(['brief', 'write'], { cwd: dir, env: later, input: JSON.stringify(refreshed) }).stderr).toContain('there is a brief for /blog/wordbill-vs-ledgerly already');
    const r = run(['brief', 'write', '--refresh'], { cwd: dir, env: later, input: JSON.stringify(refreshed) });
    expect(r.stdout.trim()).toBe('refreshed the brief for /blog/wordbill-vs-ledgerly (discovery/briefs/wordbill-vs-ledgerly.md)');
    const text = readFileSync(join(dir, 'discovery', 'briefs', 'wordbill-vs-ledgerly.md'), 'utf8');
    expect(text).toContain('written 2026-12-17, refreshed 2026-12-24.');
    // A brief fresh from the record still waits for the next check of that page.
    run(['competitors', 'check'], { cwd: dir, env: later });
    expect(JSON.parse(run(['brief', 'list', '--json'], { cwd: dir, env: later }).stdout)[0].comparison).toMatchObject({ stale: false });

    const page = join(tempDir(), 'draft.md');
    writeFileSync(page, PAGE.replace('$9', '$11').replace('December 17, 2026', 'December 17, 2026 and December 24, 2026'));
    expect(run(['brief', 'draft-branch', 'wordbill-vs-ledgerly', '--draft', page, '--refresh'], { cwd: dir, env: later }).stdout).toMatch(/^put the brief and the draft on discovery\/refresh-wordbill-vs-ledgerly-2026-12-24/);
  });
});
