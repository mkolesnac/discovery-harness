/**
 * gaps: the evidence per question and per search (pure), the candidates' checks, then
 * the tool in the fixture, live and before launch.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, describe, expect, test } from 'vitest';

import { cleanup, makeProject, run } from '../../tests/helpers.mjs';
import { checkCandidates, competitorEvidence, questionEvidence, searchEvidence } from './gapsLib.mjs';

afterAll(cleanup);

const CANDIDATE = { questionId: 'q02', question: 'How do I invoice a translation agency per word with a minimum fee?', route: '/blog/per-word-minimum-fee', evidence: '3 of 4 assistants answer without naming Wordbill', unique: "Wordbill applies each client's per-word rate and minimum fee." };

describe('the pure half', () => {
  test('per question: who did not name the product, and whom they cited instead', () => {
    const set = { questions: [{ id: 'q01', kind: 'category', text: 'Best tool?' }] };
    const ai = { results: [
      { question: 'q01', assistant: 'claude', mentioned: true, cited: true, competitorsNamed: [], citedDomains: ['wordbill.example'] },
      { question: 'q01', assistant: 'gemini', mentioned: false, cited: false, competitorsNamed: ['Ledgerly'], citedDomains: ['ledgerly.example', 'forum.example'] },
      { question: 'q01', assistant: 'chatgpt', mentioned: false, cited: false, competitorsNamed: [], citedDomains: ['forum.example'] },
      { question: 'q01', assistant: 'perplexity', error: 'x' },
    ] };
    expect(questionEvidence(set, ai)).toEqual([{ id: 'q01', kind: 'category', text: 'Best tool?', answers: 3, named: 1, notNamedBy: ['gemini', 'chatgpt'], competitorsNamed: ['Ledgerly'], citedInstead: ['forum.example', 'ledgerly.example'] }]);
  });

  test('per search: the page Google showed, and whether it was the homepage', () => {
    const search = { queries: [{ query: 'a', impressions: 9, clicks: 0, position: 12 }], queryPages: [{ query: 'a', page: 'https://w.example/', impressions: 7 }, { query: 'a', page: 'https://w.example/x', impressions: 2 }] };
    expect(searchEvidence(search, 'https://w.example')).toEqual([{ query: 'a', impressions: 9, clicks: 0, position: 12, page: 'https://w.example/', onHomepage: true }]);
  });

  test('per competitor: its record, the answers that name it, the searches that hold its name, its comparisons', () => {
    const ai = { results: [
      { question: 'q01', assistant: 'chatgpt', mentioned: false, competitorsNamed: ['Ledgerly'] },
      { question: 'q01', assistant: 'claude', mentioned: true, competitorsNamed: ['Ledgerly'] },
      { question: 'q02', assistant: 'claude', error: 'x', competitorsNamed: [] },
    ] };
    const search = { queries: [{ query: 'ledgerly alternative', impressions: 40, position: 9 }, { query: 'invoice', impressions: 90, position: 3 }] };
    const records = new Map([['ledgerly', { lines: [1, 2], written: '2026-12-17' }]]);
    const briefs = [{ slug: 'wordbill-vs-ledgerly', route: '/compare/wordbill-vs-ledgerly', compare: { competitor: 'Ledgerly', kind: 'vs' } }, { slug: 'x', route: '/x' }];
    expect(competitorEvidence([{ name: 'Ledgerly', domain: 'ledgerly.example' }], { ai, search, records, briefs, slugOf: (n) => n.toLowerCase() })).toEqual([
      { name: 'Ledgerly', domain: 'ledgerly.example', record: { lines: 2, written: '2026-12-17' }, namedWithoutProduct: ['q01'], namedBesideProduct: ['q01'], searches: [{ query: 'ledgerly alternative', impressions: 40, position: 9 }], comparisons: [{ slug: 'wordbill-vs-ledgerly', route: '/compare/wordbill-vs-ledgerly', kind: 'vs' }] },
    ]);
  });

  test("the candidates' checks", () => {
    expect(checkCandidates([CANDIDATE], { max: 3, questionIds: ['q02'], briefedIds: [] })).toEqual([]);
    expect(checkCandidates([{ ...CANDIDATE, unique: '', questionId: 'q09' }], { max: 3, questionIds: ['q02'], briefedIds: [] })).toEqual(['candidate 1: q09 is not in the question set', 'candidate 1: nothing only the product can say']);
    expect(checkCandidates([CANDIDATE], { max: 3, questionIds: ['q02'], briefedIds: ['q02'] })).toEqual(['candidate 1: q02 has a brief already']);
    const vs = { ...CANDIDATE, questionId: null, route: '/compare/wordbill-vs-ledgerly', competitor: 'Ledgerly', comparison: 'vs' };
    const opts = { max: 3, questionIds: ['q02'], briefedIds: [], competitors: ['Ledgerly'], kinds: ['vs', 'alternatives'] };
    expect(checkCandidates([vs], opts)).toEqual([]);
    expect(checkCandidates([{ ...vs, competitor: 'Quillbill', comparison: 'table' }], opts)).toEqual(['candidate 1: Quillbill is not a watched competitor', 'candidate 1: a comparison page is one of vs, alternatives ("comparison")']);
  });
});

describe('run in the fixture', () => {
  test('a live site: the evidence, then the saved candidates reach the report', () => {
    const { dir, env } = makeProject();
    for (const t of ['search-data', 'index-status', 'ai-check']) run([t], { cwd: dir, env });
    const g = JSON.parse(run(['gaps'], { cwd: dir, env }).stdout);
    expect(g.pagesFrom).toBe('the live site');
    expect(g.pages.find((p) => p.route === '/pricing')).toMatchObject({ title: 'Pricing | Wordbill', h1: 'One plan, $12 a month', description: 'Unlimited clients and invoices.' });
    expect(g.searches.find((s) => s.query === 'how to invoice a translation agency')).toMatchObject({ page: 'https://wordbill.example/', onHomepage: true });
    expect(g.questions.find((q) => q.id === 'q02')).toMatchObject({ named: 1, notNamedBy: ['chatgpt', 'claude', 'gemini'] });
    expect(g.cap).toEqual({ max: 2, writtenThisWeek: 0, suggest: 3, comparisons: { max: 1, writtenThisWeek: 0 } });
    expect(g.competitors[0]).toEqual({ name: 'Ledgerly', domain: 'ledgerly.example', record: null, namedWithoutProduct: ['q01', 'q03'], namedBesideProduct: ['q01', 'q03', 'q05'], searches: [], comparisons: [] });
    expect(run(['gaps', 'save'], { cwd: dir, env, input: JSON.stringify([CANDIDATE]) }).stdout.trim()).toBe('saved 1 page candidate(s) for 2026-W51');
    const r = JSON.parse(run(['report', '--json'], { cwd: dir, env }).stdout);
    expect(readFileSync(r.path, 'utf8')).toContain(`| ${CANDIDATE.question} | ${CANDIDATE.evidence} | ${CANDIDATE.unique} |`);
  });

  test('before launch, the pages come from the source folder', () => {
    const { dir, env } = makeProject({ searchConsole: false });
    const p = join(dir, 'discovery-harness.json');
    writeFileSync(p, JSON.stringify({ ...JSON.parse(readFileSync(p, 'utf8')), siteUrl: null, searchConsole: { property: null } }));
    const g = JSON.parse(run(['gaps'], { cwd: dir, env }).stdout);
    expect(g.pagesFrom).toBe('the source folder');
    expect(g.pages.map((x) => x.route).sort()).toEqual(['/', '/blog/invoice-per-word', '/pricing']);
    expect(g.searches).toEqual([]);
  });
});
