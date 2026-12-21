/**
 * gaps: the evidence per question and per search (pure), the candidates' checks (strong
 * evidence for a new page, a flat site, an addition to a page the site has, none while
 * a page added before moved nothing, and an empty list as a fine answer), then the tool
 * in the fixture, live and before launch.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, describe, expect, test } from 'vitest';

import { inArticles } from '../../lib/brief.mjs';
import { cleanup, makeProject, run } from '../../tests/helpers.mjs';
import { checkCandidates, competitorEvidence, questionEvidence, searchEvidence, searchesRun, weeksNotNamed, weeksShown } from './gapsLib.mjs';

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
    const briefs = [{ slug: 'wordbill-vs-ledgerly', route: '/blog/wordbill-vs-ledgerly', compare: { competitor: 'Ledgerly', kind: 'vs' } }, { slug: 'x', route: '/x' }];
    expect(competitorEvidence([{ name: 'Ledgerly', domain: 'ledgerly.example' }], { ai, search, records, briefs, slugOf: (n) => n.toLowerCase() })).toEqual([
      { name: 'Ledgerly', domain: 'ledgerly.example', record: { lines: 2, written: '2026-12-17' }, namedWithoutProduct: ['q01'], namedBesideProduct: ['q01'], searches: [{ query: 'ledgerly alternative', impressions: 40, position: 9 }], comparisons: [{ slug: 'wordbill-vs-ledgerly', route: '/blog/wordbill-vs-ledgerly', kind: 'vs' }] },
    ]);
  });

  test("the candidates' checks", () => {
    const questions = [{ id: 'q02', answers: 4, notNamedBy: ['chatgpt', 'claude', 'gemini'] }, { id: 'q04', answers: 4, notNamedBy: ['gemini'] }];
    const base = { max: 3, questionIds: ['q02', 'q04'], briefedIds: [], articlesRoute: '/blog', inArticles, questions, minAssistants: 2, minImpressions: 50 };
    expect(checkCandidates([CANDIDATE], base)).toEqual([]);
    expect(checkCandidates([], base)).toEqual([]);
    expect(checkCandidates([{ ...CANDIDATE, unique: '', questionId: 'q09' }], base)).toEqual([
      'candidate 1: q09 is not in the question set',
      'candidate 1: nothing only the product can say',
      'candidate 1: the evidence is too weak for a new page: fewer than 2 assistants answer its question without naming the product, and it names no search shown 50 times or more',
    ]);
    expect(checkCandidates([CANDIDATE], { ...base, briefedIds: ['q02'] })).toEqual(['candidate 1: q02 has a brief already']);
    expect(checkCandidates([{ ...CANDIDATE, alsoAnswers: ['q04'] }], { ...base, briefedIds: ['q04'] })).toEqual(['candidate 1: q04 has a brief already']);
    const vs = { ...CANDIDATE, questionId: null, route: '/blog/wordbill-vs-ledgerly', competitor: 'Ledgerly', comparison: 'vs', searches: ['wordbill vs ledgerly'] };
    const opts = { ...base, competitors: ['Ledgerly'], kinds: ['vs', 'alternatives'], search: [{ query: 'wordbill vs ledgerly', impressions: 60 }] };
    expect(checkCandidates([vs], opts)).toEqual([]);
    expect(checkCandidates([{ ...vs, competitor: 'Quillbill', comparison: 'table' }], opts)).toEqual(['candidate 1: Quillbill is not a watched competitor', 'candidate 1: a comparison page is one of vs, alternatives ("comparison")']);
  });

  test('over the last weeks: how often a question went unnamed, the searches that came back, the weeks a search was shown', () => {
    const week = (results) => ({ results });
    const r = (assistant, mentioned, searches = []) => ({ question: 'q02', assistant, mentioned, searches, citedDomains: [], competitorsNamed: [] });
    const history = [
      week([r('chatgpt', false, ['translator minimum fee', 'per word invoice']), r('claude', false, ['Translator minimum fee']), r('gemini', true)]),
      week([r('chatgpt', false, ['translator minimum fee']), r('claude', true, ['agency invoice rules'])]),
      week([r('chatgpt', false), r('claude', false), { question: 'q02', assistant: 'gemini', error: 'down' }]),
    ];
    expect(weeksNotNamed(history, 'q02', 2)).toBe(2);
    expect(weeksNotNamed(history, 'q09', 1)).toBe(0);
    expect(searchesRun(history, 'q02', 2)).toEqual([{ query: 'translator minimum fee', weeks: 2, assistants: ['chatgpt', 'claude'] }]);
    expect(searchesRun(history, 'q02').map((x) => x.query)).toEqual(['translator minimum fee', 'agency invoice rules', 'per word invoice']);
    const set = { questions: [{ id: 'q02', kind: 'problem', text: 'x' }] };
    expect(questionEvidence(set, history[0], { history, minAssistants: 2, minWeeks: 2 })[0]).toMatchObject({ weeksNotNamed: 2, searchesRun: [{ query: 'translator minimum fee', weeks: 2 }] });
    expect(questionEvidence(set, history[0])[0]).not.toHaveProperty('weeksNotNamed');
    const sw = [{ queries: [{ query: 'a', impressions: 30 }, { query: 'b', impressions: 25 }] }, { queries: [{ query: 'a', impressions: 40 }] }, { queries: [] }];
    expect(weeksShown(sw, ['a', 'b'], 50)).toBe(1);
    expect(weeksShown(sw, ['a'], 30)).toBe(2);
    expect(weeksShown(sw, [], 1)).toBe(0);
  });

  test('a new page needs its bar met in more than one week; an addition to a page does not', () => {
    const base = { max: 3, questionIds: ['q02'], briefedIds: [], articlesRoute: '/blog', inArticles, minAssistants: 2, minImpressions: 50, minWeeks: 2 };
    const once = { ...base, questions: [{ id: 'q02', answers: 4, notNamedBy: ['chatgpt', 'claude'], weeksNotNamed: 1 }] };
    expect(checkCandidates([CANDIDATE], once)).toEqual(['candidate 1: the evidence held in one week only: a new page needs its bar met in at least 2 of the last weeks (its question in 1). Suggest it again once it holds, or as an addition to a page the site has']);
    expect(checkCandidates([CANDIDATE], { ...once, questions: [{ ...once.questions[0], weeksNotNamed: 2 }] })).toEqual([]);
    const bySearch = { ...CANDIDATE, questionId: null, searches: ['minimum fee invoice'] };
    const search = [{ query: 'minimum fee invoice', impressions: 80 }];
    expect(checkCandidates([bySearch], { ...base, search, searchWeeks: [{ queries: search }, { queries: [{ query: 'minimum fee invoice', impressions: 10 }] }] })[0]).toMatch(/held in one week only.*its searches in 1/);
    expect(checkCandidates([bySearch], { ...base, search, searchWeeks: [{ queries: search }, { queries: search }] })).toEqual([]);
    const grow = { questionId: 'q02', question: CANDIDATE.question, extend: '/features/word-counts', evidence: 'x', unique: 'y' };
    expect(checkCandidates([grow], once)).toEqual([]);
  });

  test('a new page needs strong evidence and a place directly in the articles folder', () => {
    const base = { max: 3, questionIds: ['q04'], briefedIds: [], articlesRoute: '/blog', inArticles, questions: [{ id: 'q04', answers: 4, notNamedBy: ['gemini'] }], search: [{ query: 'word count invoice', impressions: 30 }], minAssistants: 2, minImpressions: 50 };
    const weak = { ...CANDIDATE, questionId: 'q04', searches: ['word count invoice'] };
    expect(checkCandidates([weak], base)).toEqual(['candidate 1: the evidence is too weak for a new page: fewer than 2 assistants answer its question without naming the product, and its searches were shown 30 times, fewer than 50']);
    expect(checkCandidates([weak], { ...base, search: [{ query: 'word count invoice', impressions: 80 }] })).toEqual([]);
    expect(checkCandidates([{ ...weak, searches: ['nobody searched this'] }], base)).toContain('candidate 1: "nobody searched this" is not a search of the newest search week');
    const strong = { ...base, questions: [{ id: 'q04', answers: 4, notNamedBy: ['gemini', 'claude'] }] };
    expect(checkCandidates([{ ...weak, route: '/blog/2026/word-counts' }], strong)).toEqual(['candidate 1: /blog/2026/word-counts is not directly in the articles folder (/blog/<slug>, one level, nothing deeper)']);
    expect(checkCandidates([{ ...weak, route: '/blog/invoice-per-word' }], { ...strong, sitePages: ['/', '/blog/invoice-per-word'] })).toEqual(['candidate 1: /blog/invoice-per-word is a page the site has: give it as "extend"']);
  });

  test('an addition to a page the site has needs no new place, and goes on while a quiet page holds new ones back', () => {
    const held = [{ route: '/blog/minimum-fees', why: 'In the sitemap since 2026-W40 and shown in Google not once.' }];
    const base = { max: 3, questionIds: ['q04'], briefedIds: [], articlesRoute: '/blog', inArticles, sitePages: ['/', '/features/word-counts'], questions: [{ id: 'q04', answers: 4, notNamedBy: ['gemini'] }], minAssistants: 2, minImpressions: 50, held };
    const grow = { questionId: 'q04', question: 'How do I attach a word count to a translation invoice?', extend: '/features/word-counts', evidence: 'Gemini answers without naming Wordbill', unique: 'Sends a dated invoice with the word count attached.' };
    expect(checkCandidates([grow], base)).toEqual([]);
    expect(checkCandidates([{ ...grow, extend: '/features/nowhere' }], base)).toEqual(['candidate 1: /features/nowhere is not a page of the site']);
    expect(checkCandidates([grow, { ...CANDIDATE, questionId: null }], { ...base, search: [] })[0]).toBe('/blog/minimum-fees has moved nothing: In the sitemap since 2026-W40 and shown in Google not once. Rework or retire it before the site takes another new page; an addition to a page the site has ("extend") is still fine');
  });
});

describe('run in the fixture', () => {
  test('a live site: the evidence, then the saved candidates reach the report', () => {
    const { dir, env } = makeProject();
    // Last week's AI check too: a new page's evidence must hold in more than one week.
    run(['ai-check'], { cwd: dir, env: { ...env, DISCOVERY_HARNESS_TODAY: '2026-12-10' } });
    for (const t of ['search-data', 'index-status', 'ai-check']) run([t], { cwd: dir, env });
    const g = JSON.parse(run(['gaps'], { cwd: dir, env }).stdout);
    expect(g.pagesFrom).toBe('the live site');
    expect(g.pages.find((p) => p.route === '/pricing')).toMatchObject({ title: 'Pricing | Wordbill', h1: 'One plan, $12 a month', description: 'Unlimited clients and invoices.' });
    expect(g.searches.find((s) => s.query === 'how to invoice a translation agency')).toMatchObject({ page: 'https://wordbill.example/', onHomepage: true });
    expect(g.questions.find((q) => q.id === 'q02')).toMatchObject({ named: 1, notNamedBy: ['chatgpt', 'claude', 'gemini'], weeksNotNamed: 2 });
    expect(g.questions.find((q) => q.id === 'q02').searchesRun).toEqual([{ query: 'How do I invoice a translation agency per word with a minimum fee?', weeks: 2, assistants: ['chatgpt', 'claude', 'gemini'] }]);
    expect(g.ceiling).toMatchObject({ maxNewPages: 2, weeks: 4, since: '2026-W48', briefed: 0, suggestAtMost: 3, comparisons: { max: 1, briefed: 0 } });
    expect(g.ceiling.note).toMatch(/never a target/);
    expect(g.bar).toEqual({ assistantsNotNaming: 2, searchImpressions: 50, weeks: 2, ofWeeks: 4, articlesRoute: '/blog' });
    expect(g.held).toEqual([]);
    expect(g.competitors[0]).toEqual({ name: 'Ledgerly', domain: 'ledgerly.example', record: null, namedWithoutProduct: ['q01', 'q03'], namedBesideProduct: ['q01', 'q03', 'q05'], searches: [], comparisons: [] });
    expect(run(['gaps', 'save'], { cwd: dir, env, input: JSON.stringify([CANDIDATE]) }).stdout.trim()).toBe('saved 1 page candidate(s) for 2026-W51');
    const r = JSON.parse(run(['report', '--json'], { cwd: dir, env }).stdout);
    expect(readFileSync(r.path, 'utf8')).toContain(`| ${CANDIDATE.question} | ${CANDIDATE.evidence} | ${CANDIDATE.unique} |`);
    // A question the site's pages can hold is an addition, not a new page; a weak one is no page at all.
    const grow = { questionId: 'q04', question: 'How do I attach a word count to a translation invoice?', extend: '/features/word-counts', evidence: 'Assistants send buyers to forum threads', unique: 'Sends a dated invoice with the word count attached.' };
    const weak = { questionId: 'q05', question: 'Which invoicing apps count words in .docx and .xliff files?', route: '/blog/apps-that-count-words', evidence: 'Every assistant names Wordbill already', unique: 'Counts the words of each source file: .docx, .xliff and .txt.' };
    expect(run(['gaps', 'save'], { cwd: dir, env, input: JSON.stringify([weak]) }).stderr).toMatch(/the evidence is too weak for a new page/);
    expect(run(['gaps', 'save'], { cwd: dir, env, input: JSON.stringify([{ ...weak, searches: ['xliff word count'] }]) }).status).toBe(0);
    expect(run(['gaps', 'save'], { cwd: dir, env, input: JSON.stringify([grow]) }).status).toBe(0);
    let report = readFileSync(JSON.parse(run(['report', '--json'], { cwd: dir, env }).stdout).path, 'utf8');
    expect(report).toContain(`| ${grow.question} | /features/word-counts | ${grow.evidence} | ${grow.unique} |`);
    // Nothing passed the bar: that is said, and it is fine.
    expect(run(['gaps', 'save'], { cwd: dir, env, input: '[]' }).stdout.trim()).toBe('saved 0 page candidate(s) for 2026-W51');
    report = readFileSync(JSON.parse(run(['report', '--json'], { cwd: dir, env }).stdout).path, 'utf8');
    expect(report).toContain('No new pages this week: nothing passed the bar.');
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
