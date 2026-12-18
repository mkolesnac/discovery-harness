/**
 * competitors: a record's rules and form, what a re-read finds, whether a comparison
 * still rests on lines that hold, the products named that nobody watches (pure); then
 * the tool in the fixture: write, show, check (with a page that changed) and named.
 */
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, describe, expect, test } from 'vitest';

import { checkRecord, comparisonState, formatRecord, lineStates, parseRecord } from '../../lib/competitor.mjs';
import { FIXTURE, cleanup, makeProject, run, tempDir } from '../../tests/helpers.mjs';
import { namedNotWatched } from './competitorsLib.mjs';

afterAll(cleanup);

const LEDGERLY = JSON.parse(readFileSync(join(FIXTURE, 'ledgerly.json'), 'utf8'));
const WATCHED = [{ name: 'Ledgerly', domain: 'ledgerly.example' }, { name: 'Tallybook', domain: 'tallybook.example' }];
const ctx = { watched: WATCHED, ownDomains: ['wordbill.example'], today: '2026-12-17', records: [], maxRecords: 3 };
const line = (section, text, url, read = '2026-12-17') => ({ section, text, source: { url, read } });

describe('the record', () => {
  test('the fixture record keeps the rules, and reads back as written', () => {
    expect(checkRecord(LEDGERLY, ctx)).toEqual([]);
    const back = parseRecord(formatRecord(LEDGERLY, { since: '2026-12-10', written: '2026-12-17' }));
    expect(back).toEqual({ name: 'Ledgerly', site: 'https://ledgerly.example', since: '2026-12-10', written: '2026-12-17', lines: LEDGERLY.lines });
  });

  test('every line rests on a dated page that is not the product\'s, says it in plain words, and no rating rests on the competitor\'s own words', () => {
    const r = {
      name: 'Ledgerly',
      site: 'https://ledgerly.example',
      lines: [
        line('What it is', 'Invoicing.', 'https://ledgerly.example/'),
        line('Prices', 'Plans from $9 a month.', 'https://ledgerly.example/pricing', null),
        line('What it offers', 'Hourly invoices.', 'https://wordbill.example/compare'),
        line('What it offers', 'Rated 4.9 out of 5.', 'https://ledgerly.example/'),
        line('What it offers', 'It calls itself "the friendliest invoicing tool".', 'https://ledgerly.example/'),
        line('Who knows', 'Something.', 'https://ledgerly.example/'),
        { section: 'Prices', text: 'Cheap.' },
        line('Prices', 'Plans from $9 a month.', 'https://ledgerly.example/pricing', '2026-12-20'),
      ],
    };
    expect(checkRecord(r, ctx)).toEqual([
      'line "Plans from $9 a month.": the page has no date it was read',
      'line "Hourly invoices.": it rests on the product\'s own site; a line about a competitor rests on a page that is not the product\'s',
      'line "Rated 4.9 out of 5.": a rating rests on the site that shows it, never on the competitor\'s own words',
      'line "It calls itself "the friendliest invoicing tool".": a line says what the page says in plain words, not as a quote',
      'line "Something.": the section "Who knows" is none of What it is, What it offers, What it does not offer, Prices, Who it is for',
      'line "Cheap.": it rests on no page: give the address it was read at',
      'line "Plans from $9 a month.": the page was read 2026-12-20, after today',
      'line "Plans from $9 a month.": it is in the record twice',
    ]);
  });

  test('only a watched competitor, and three records at most', () => {
    expect(checkRecord({ ...LEDGERLY, name: 'Quillbill' }, ctx)).toEqual(['Quillbill is not a watched competitor: add it to the settings first (setup --set competitors=…)']);
    expect(checkRecord(LEDGERLY, { ...ctx, records: ['a', 'b', 'c'] })).toEqual(['3 competitors have a record, the most there may be (3)']);
    expect(checkRecord(LEDGERLY, { ...ctx, records: ['ledgerly', 'b', 'c'] })).toEqual([]);
  });
});

describe('the weekly re-read', () => {
  const record = { name: 'Ledgerly', lines: LEDGERLY.lines };
  const pages = new Map([
    ['https://ledgerly.example/', { status: 200, text: 'Invoicing for small agencies and freelancers.', hash: 'a' }],
    ['https://ledgerly.example/features', { status: 200, text: 'Hourly and fixed-price invoices.', hash: 'b' }],
    ['https://ledgerly.example/pricing', { status: 200, text: 'Plans from $11 a month.', hash: 'c2' }],
  ]);

  test('a line holds, changed (a number is gone) or is gone; a page whose text moved is marked', () => {
    const states = lineStates('ledgerly', record, new Map([...pages].filter(([u]) => !u.endsWith('/features'))), { 'https://ledgerly.example/pricing': 'c1' });
    expect(states.map((s) => [s.text, s.state, s.missing, s.pageChanged])).toEqual([
      ['Invoicing for small agencies and freelancers.', 'holds', [], null],
      ['Hourly and fixed-price invoices.', 'gone', [], null],
      ['Recurring invoices and time tracking.', 'gone', [], null],
      ['It does not count words.', 'gone', [], null],
      ['Plans from $9 a month.', 'changed', ['9'], true],
    ]);
  });

  test('a comparison is stale where a line changed, was read again, left the record or grew old', () => {
    const compare = { competitor: 'Ledgerly', rows: [{ theirs: { text: 'Plans from $9 a month.', source: { url: 'https://ledgerly.example/pricing', read: '2026-12-17' } } }, { theirs: { text: 'It does not count words.', source: { url: 'https://ledgerly.example/features', read: '2026-12-17' } } }] };
    expect(comparisonState(compare, record, { today: '2026-12-24', maxDays: 90 })).toEqual({ stale: false, reasons: [] });
    const checked = lineStates('ledgerly', record, pages);
    expect(comparisonState(compare, record, { checked, today: '2026-12-24', maxDays: 90 }).reasons).toEqual(['"Plans from $9 a month.": its page no longer holds 9']);
    const gone = lineStates('ledgerly', record, new Map());
    expect(comparisonState(compare, record, { checked: gone, today: '2026-12-24', maxDays: 90 }).reasons).toEqual(['"Plans from $9 a month.": its page is gone (not read)', '"It does not count words.": its page is gone (not read)']);
    const reread = { name: 'Ledgerly', lines: [line('Prices', 'Plans from $11 a month.', 'https://ledgerly.example/pricing', '2026-12-24'), line('What it does not offer', 'It does not count words.', 'https://ledgerly.example/features', '2026-12-24')] };
    expect(comparisonState(compare, reread, { today: '2027-04-01', maxDays: 90 }).reasons).toEqual([
      'the record no longer says "Plans from $9 a month."',
      '"Plans from $9 a month." was read 105 days ago, more than 90',
      '"It does not count words." was read again on 2026-12-24; the page shows 2026-12-17',
      '"It does not count words." was read 105 days ago, more than 90',
    ]);
    expect(comparisonState(compare, undefined, {})).toEqual({ stale: true, reasons: ['Ledgerly has no record any more'] });
  });
});

describe('products named that nobody watches', () => {
  test('a name counts only where the answer cites a site of its own; known names, platforms and the product are left out', () => {
    const answers = [
      { assistant: 'chatgpt', questionId: 'q01', text: 'Try Quillbill, or Ledgerly. Reddit likes Quillbill too.', citations: [{ url: 'https://quillbill.example/' }, { url: 'https://ledgerly.example/' }, { url: 'https://www.reddit.com/r/x' }] },
      { assistant: 'claude', questionId: 'q03', text: 'Invoicely is popular. Quillbill as well.', citations: [{ url: 'https://app.quillbill.example/x' }] },
      { assistant: 'gemini', questionId: 'q02', text: 'Use Sheetwise.', citations: [] },
    ];
    expect(namedNotWatched(answers, { names: ['Wordbill'], competitors: WATCHED, ownDomains: ['wordbill.example'] })).toEqual([
      { name: 'Quillbill', domain: 'quillbill.example', answers: 2, assistants: ['chatgpt', 'claude'], questions: ['q01', 'q03'] },
    ]);
  });

  test('in a language that changes a name\'s ending, the name still counts', () => {
    const answers = [{ assistant: 'chatgpt', questionId: 'q01', text: 'Zkuste Quillbillu nebo Wordbill.', citations: [{ url: 'https://quillbill.example/' }] }];
    expect(namedNotWatched(answers, { names: ['Wordbill'], competitors: WATCHED, inflect: true }).map((n) => n.name)).toEqual(['Quillbill']);
  });
});

describe('the tool in the fixture', () => {
  test('write, show, and a record that breaks a rule is refused', () => {
    const { dir, env } = makeProject();
    expect(run(['competitors', 'show'], { cwd: dir, env }).stdout.trim()).toBe('no record yet: Ledgerly, Tallybook');
    const w = run(['competitors', 'write', '--fetch'], { cwd: dir, env, input: JSON.stringify(LEDGERLY) });
    expect(w.stderr).toBe('');
    expect(w.stdout.trim()).toBe('wrote the record of Ledgerly (discovery/competitors/ledgerly.md), 5 line(s)');
    expect(readFileSync(join(dir, 'discovery', 'competitors', 'ledgerly.md'), 'utf8')).toContain('- Plans from $9 a month. [source: https://ledgerly.example/pricing, read 2026-12-17]');
    const show = JSON.parse(run(['competitors', 'show', '--json'], { cwd: dir, env }).stdout);
    expect(show.records[0].lines[4]).toEqual({ section: 'Prices', text: 'Plans from $9 a month.', url: 'https://ledgerly.example/pricing', read: '2026-12-17', ageDays: 0, state: 'not checked yet' });
    expect(show.withoutRecord).toEqual(['Tallybook']);

    const wrong = { ...LEDGERLY, lines: [...LEDGERLY.lines, line('Prices', 'Team plan: $39 a month.', 'https://ledgerly.example/pricing')] };
    const r = run(['competitors', 'write', '--fetch'], { cwd: dir, env, input: JSON.stringify(wrong) });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('the source https://ledgerly.example/pricing does not hold 39 ("Team plan: $39 a month.")');
  });

  test('check: every line holds, then the prices page changes', () => {
    const { dir, env } = makeProject();
    expect(run(['competitors', 'check'], { cwd: dir, env }).stdout.trim()).toBe('no competitor record yet: nothing to check');
    run(['competitors', 'write'], { cwd: dir, env, input: JSON.stringify(LEDGERLY) });
    expect(run(['competitors', 'check', '--date', '2026-12-10'], { cwd: dir, env }).stdout.trim()).toBe('checked 3 page(s) for 1 competitor(s): 5 line(s) hold, 0 changed, 0 gone');

    // The same recordings, with Ledgerly's prices page repriced and its features page gone.
    const replay = tempDir('dsh-replay-');
    cpSync(join(FIXTURE, 'recordings'), replay, { recursive: true });
    const pages = JSON.parse(readFileSync(join(replay, 'competitor-pages.json'), 'utf8'));
    const priced = pages.find((p) => p.match.url.endsWith('/pricing'));
    writeFileSync(join(replay, '0-changed.json'), JSON.stringify([{ ...priced, body: priced.body.replace('$9', '$11') }, { match: { method: 'GET', url: 'https://ledgerly.example/features' }, status: 404, body: 'Not found' }]));
    const env2 = { ...env, DISCOVERY_HARNESS_REPLAY: replay };
    expect(run(['competitors', 'check'], { cwd: dir, env: env2 }).stdout.trim()).toBe('checked 3 page(s) for 1 competitor(s): 1 line(s) hold, 1 changed, 3 gone');
    const show = JSON.parse(run(['competitors', 'show', '--json'], { cwd: dir, env: env2 }).stdout);
    expect(show.records[0].lines.map((l) => l.state)).toEqual(['holds', 'gone', 'gone', 'gone', 'changed']);
    const check = JSON.parse(readFileSync(join(dir, '.discovery-harness', 'history', '2026-W51', 'competitors.json'), 'utf8'));
    expect(check.pages.find((p) => p.url.endsWith('/pricing'))).toMatchObject({ status: 200, changedSinceLastCheck: true });
    expect(check.pages.find((p) => p.url.endsWith('/features'))).toMatchObject({ status: 404, error: 'it answers 404' });
    expect(JSON.parse(run(['history', '--json'], { cwd: dir, env }).stdout).competitorsDue).toBe(false);
  });

  test('named: the products the answers name and cite, that nobody watches', () => {
    const { dir, env } = makeProject();
    run(['ai-check'], { cwd: dir, env });
    expect(run(['competitors', 'named'], { cwd: dir, env }).stdout.trim()).toBe('Quillbill (quillbill.example): 1 answer(s), chatgpt');
  });
});
