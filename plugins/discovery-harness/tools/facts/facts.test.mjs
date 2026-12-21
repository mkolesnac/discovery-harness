/**
 * facts: the verdicts held to the answers' own words and the record's lines (pure), the
 * findings with their routes and repeats, then the tool in the fixture: the fact
 * questions asked once in four weeks, judged, saved, a correction drafted from a
 * finding, and the report's part.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, describe, expect, test } from 'vitest';

import { cleanup, makeProject, run } from '../../tests/helpers.mjs';
import { factsDue } from '../ai-check/aiCheckLib.mjs';
import { shiftWeek } from '../../lib/weeks.mjs';
import { checkVerdicts, factAnswers, findings, originOf } from './factsLib.mjs';

afterAll(cleanup);

const RECORD = '## What it does\n\n- Costs $12 a month, or $120 a year.\n\n## What it never does\n\n- It does not translate anything.\n';
const ANSWERS = factAnswers([
  { questionId: 'q07', kind: 'fact', question: 'How much does Wordbill cost?', assistant: 'chatgpt', text: 'Wordbill costs $9 a month. It has no yearly plan.', citations: [{ url: 'https://saasdirectory.example/wordbill', domain: 'saasdirectory.example' }] },
  { questionId: 'q07', kind: 'fact', question: 'How much does Wordbill cost?', assistant: 'claude', text: 'Wordbill costs $9 a month, according to its launch post.', citations: [{ url: 'https://wordbill.example/blog/launch', domain: 'wordbill.example' }] },
  { questionId: 'q07', kind: 'fact', assistant: 'gemini', error: 'down' },
  { questionId: 'q01', kind: 'category', assistant: 'chatgpt', text: 'x', citations: [] },
]);
const PRICE = 'Costs $12 a month, or $120 a year.';
const GOOD = [
  { questionId: 'q07', assistant: 'chatgpt', claim: 'Wordbill costs $9 a month.', verdict: 'outdated', record: PRICE, source: 'https://saasdirectory.example/wordbill' },
  { questionId: 'q07', assistant: 'chatgpt', claim: 'It has no yearly plan.', verdict: 'wrong', record: PRICE, source: null },
  { questionId: 'q07', assistant: 'claude', claim: 'Wordbill costs $9 a month, according to its launch post.', verdict: 'outdated', record: PRICE, source: 'https://wordbill.example/blog/launch' },
];

describe('the pure half', () => {
  test("a week's fact answers: the fact kind alone, failed ones left out", () => {
    expect(ANSWERS.map((a) => `${a.assistant}/${a.questionId}`)).toEqual(['chatgpt/q07', 'claude/q07']);
  });

  test('verdicts that hold the answers to their own words and the record to its lines', () => {
    expect(checkVerdicts(GOOD, { answers: ANSWERS, recordText: RECORD })).toEqual([]);
    expect(checkVerdicts([
      { questionId: 'q07', assistant: 'chatgpt', claim: 'Wordbill is $9 monthly.', verdict: 'outdated', record: PRICE },
      { questionId: 'q07', assistant: 'chatgpt', claim: 'It has no yearly plan.', verdict: 'wrong' },
      { questionId: 'q07', assistant: 'chatgpt', claim: 'It has no yearly plan.', verdict: 'wrong', record: 'It has a free plan.' },
      { questionId: 'q07', assistant: 'chatgpt', claim: 'It has no yearly plan.', verdict: 'bad', source: 'https://elsewhere.example/' },
      { questionId: 'q07', assistant: 'chatgpt', claim: 'It has no yearly plan.', verdict: 'confused' },
      { questionId: 'q09', assistant: 'perplexity', claim: 'x', verdict: 'correct' },
    ], { answers: ANSWERS, recordText: RECORD })).toEqual([
      'claim 1: "Wordbill is $9 monthly." is not word for word in chatgpt\'s answer: quote the answer, never a paraphrase',
      'claim 2: a claim marked wrong names the line of the product record it is judged by ("record")',
      'claim 3: "It has a free plan." is not a line of the product record: a claim the record does not cover is a question for the owner, never a verdict',
      'claim 4: the verdict "bad" is none of correct, outdated, wrong, missing, confused',
      'claim 4: https://elsewhere.example/ is not among the pages chatgpt\'s answer cited',
      'claim 5: a confused claim names whom it confuses the product with ("confusedWith")',
      'claim 6: no fact answer of perplexity to q09 this fact week',
      "claude's answer to q07 has no claim judged: every fact answer is read, a correct one too",
    ]);
    expect(checkVerdicts({}, { answers: ANSWERS, recordText: RECORD })).toEqual(['give a JSON list of claims']);
  });

  test('where a claim comes from: the own site, another site, or no page that holds it', () => {
    const domains = ['wordbill.example'];
    expect(originOf({ source: 'https://app.wordbill.example/old' }, domains)).toEqual({ kind: 'own', url: 'https://app.wordbill.example/old', route: '/old' });
    expect(originOf({ source: 'https://saasdirectory.example/wordbill' }, domains)).toEqual({ kind: 'other', url: 'https://saasdirectory.example/wordbill', site: 'saasdirectory.example' });
    expect(originOf({ source: 'https://saasdirectory.example/wordbill', holds: false }, domains)).toEqual({ kind: 'none' });
    expect(originOf({ source: null }, domains)).toEqual({ kind: 'none' });
  });

  test('findings: grouped by what the record says, repeated twice to count, raised ones first and drafted for nobody', () => {
    const f = findings(GOOD, { domains: ['wordbill.example'], repeat: 2 });
    expect(f[0]).toMatchObject({ verdict: 'outdated', record: PRICE, repeats: 2, finding: true, routes: [{ route: 'correction', url: 'https://saasdirectory.example/wordbill', site: 'saasdirectory.example' }, { route: 'update', page: '/blog/launch', url: 'https://wordbill.example/blog/launch' }] });
    expect(f[1]).toMatchObject({ verdict: 'wrong', repeats: 1, finding: false, routes: [{ route: 'memory' }] });
    const again = findings([GOOD[1]], { domains: [], earlier: [{ ...GOOD[1], week: '2026-W47' }], repeat: 2 });
    expect(again[0]).toMatchObject({ repeats: 2, earlier: ['2026-W47'], finding: true });
    const raised = findings([...GOOD, { questionId: 'q07', assistant: 'claude', claim: 'Wordbill leaked its users\' invoices.', verdict: 'wrong', record: PRICE, raise: true }], { domains: [], repeat: 5 });
    expect(raised[0]).toMatchObject({ raised: true, finding: true, routes: [{ route: 'raised' }] });
    expect(findings([{ ...GOOD[0], verdict: 'correct' }], { domains: [], repeat: 2 })).toEqual([]);
  });

  test('the fact questions are due once in four weeks', () => {
    const o = { factWeeks: 4, shift: shiftWeek };
    expect(factsDue('2026-W51', [], o)).toBe(true);
    expect(factsDue('2026-W51', ['2026-W48'], o)).toBe(false);
    expect(factsDue('2026-W51', ['2026-W47'], o)).toBe(true);
    expect(factsDue('2027-W01', ['2026-W52'], o)).toBe(false);
  });
});

describe('run in the fixture', () => {
  test('asked, judged, saved; a correction drafted from a finding; the report says what is wrong', () => {
    const { dir, env, ctx } = makeProject();
    const qPath = join(dir, 'discovery', 'questions.md');
    const set = readFileSync(qPath, 'utf8').replace('Version 1,', 'Version 2,');
    writeFileSync(qPath, `${set.trimEnd()}\n| q07 | fact | How much does Wordbill cost? |\n| q08 | fact | Can Wordbill translate my .docx files? |\n`);
    expect(JSON.parse(run(['facts'], { cwd: dir, env }).stdout)).toMatchObject({ week: null, answers: [] });
    const asked = JSON.parse(run(['ai-check', '--json'], { cwd: dir, env }).stdout);
    expect(asked).toMatchObject({ asked: 32, factAnswers: 8 });
    const ai = JSON.parse(readFileSync(join(ctx.historyDir, '2026-W51', 'ai.json'), 'utf8'));
    expect(ai.results.some((r) => r.kind === 'fact')).toBe(false);
    expect(JSON.parse(run(['history', '--json'], { cwd: dir, env }).stdout).factsDue).toBe(true);

    const f = JSON.parse(run(['facts'], { cwd: dir, env }).stdout);
    expect(f).toMatchObject({ week: '2026-W51', saved: false, repeat: 2 });
    expect(f.answers).toHaveLength(8);
    expect(f.record).toContain('Costs $12 a month, or $120 a year.');

    const price = 'Costs $12 a month, or $120 a year.';
    const never = 'It does not translate anything.';
    const claims = [
      { questionId: 'q07', assistant: 'chatgpt', claim: 'Wordbill costs $9 a month.', verdict: 'outdated', record: price, source: 'https://saasdirectory.example/wordbill' },
      { questionId: 'q07', assistant: 'chatgpt', claim: 'It has no yearly plan.', verdict: 'wrong', record: price, source: null },
      { questionId: 'q07', assistant: 'perplexity', claim: 'Wordbill is priced at $9 per month.', verdict: 'outdated', record: price, source: null },
      { questionId: 'q07', assistant: 'claude', claim: 'Wordbill costs $9 a month, according to its launch post.', verdict: 'outdated', record: price, source: 'https://wordbill.example/blog/launch' },
      { questionId: 'q07', assistant: 'gemini', claim: 'Wordbill costs $12 a month, or $120 a year.', verdict: 'correct', record: price },
      { questionId: 'q08', assistant: 'chatgpt', claim: 'Yes, Wordbill can machine-translate your .docx files before it invoices them.', verdict: 'wrong', record: never, source: null },
      { questionId: 'q08', assistant: 'perplexity', claim: 'it does not translate.', verdict: 'correct', record: never },
      { questionId: 'q08', assistant: 'claude', claim: 'Wordbill does not translate', verdict: 'correct', record: never },
      { questionId: 'q08', assistant: 'gemini', claim: 'No, Wordbill is an invoicing tool.', verdict: 'correct' },
    ];
    expect(run(['facts', 'save'], { cwd: dir, env, input: JSON.stringify(claims.filter((c) => c.assistant !== 'gemini')) }).stderr).toContain("gemini's answer to q07 has no claim judged");
    const saved = run(['facts', 'save'], { cwd: dir, env, input: JSON.stringify(claims) });
    expect(saved.stdout.trim()).toBe('saved 9 claim(s) from 8 fact answer(s) of 2026-W51: 1 finding(s)');
    const rec = JSON.parse(readFileSync(join(ctx.historyDir, '2026-W51', 'facts.json'), 'utf8'));
    expect(rec.claims[0]).toMatchObject({ holds: true });
    expect(rec.findings[0]).toMatchObject({ verdict: 'outdated', repeats: 3, finding: true });
    expect(rec.findings[0].routes.map((r) => r.route)).toEqual(['correction', 'memory', 'update']);
    expect(JSON.parse(run(['history', '--json'], { cwd: dir, env }).stdout).factsDue).toBe(false);

    // The finding's other site may now be sent a correction; a site no finding names may not.
    const correction = {
      kind: 'correction',
      place: { url: 'https://saasdirectory.example/wordbill', title: 'Wordbill on SaaS Directory' },
      evidence: 'ChatGPT cites this page for an old price of Wordbill',
      language: 'en',
      wrong: 'Wordbill costs $9 a month.',
      claims: [{ text: 'Wordbill costs $12 a month, or $120 a year.', fact: 'What it does' }],
      disclosure: 'I make Wordbill.',
      text: 'Hello, your page on Wordbill says: "Wordbill costs $9 a month." That price is out of date: Wordbill costs $12 a month, or $120 a year. Could you correct it?\n\nI make Wordbill.',
    };
    expect(run(['mention', 'write'], { cwd: dir, env, input: JSON.stringify(correction) }).status).toBe(0);
    expect(run(['mention', 'write'], { cwd: dir, env, input: JSON.stringify({ ...correction, place: { url: 'https://elsewhere.example/wordbill' } }) }).stdout).toContain('no finding of the fact check sends a correction to https://elsewhere.example/wordbill');

    const md = readFileSync(JSON.parse(run(['report', '--json'], { cwd: dir, env }).stdout).path, 'utf8');
    expect(md).toContain('### What the assistants get wrong about Wordbill');
    expect(md).toContain('| Wordbill costs $9 a month. | ChatGPT, Perplexity, Claude | Costs $12 a month, or $120 a year. |');
    expect(md).toContain('saasdirectory.example says it: a note asking them to correct it is drafted for you to send');
    expect(md).toContain('your page /blog/launch says it: a fix to that page is suggested');
    expect(md).toContain('2 other claims are wrong in one answer only');

    // The week after, the fact questions are not asked again.
    expect(JSON.parse(run(['ai-check', '--json'], { cwd: dir, env: { ...env, DISCOVERY_HARNESS_TODAY: '2026-12-24' } }).stdout)).toMatchObject({ asked: 24, factAnswers: 0 });
  });
});
