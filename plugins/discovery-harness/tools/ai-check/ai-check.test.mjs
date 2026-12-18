/**
 * ai-check: one answer scored and a week gathered (pure), then the tool run against
 * the fixture's recorded assistants: a failed answer, a run that goes on where it
 * stopped, and the cap.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, describe, expect, test } from 'vitest';

import { cleanup, makeProject, run } from '../../tests/helpers.mjs';
import { aiRecord, firstMention, plan, scoreAnswer } from './aiCheckLib.mjs';

afterAll(cleanup);

const scoring = { names: ['Wordbill', 'WordBill'], domains: ['wordbill.example'], competitors: [{ name: 'Ledgerly', domain: 'ledgerly.example' }, { name: 'Tallybook', domain: null }] };

describe('one answer', () => {
  test('whole words only, case aside', () => {
    expect(firstMention('Try wordbill today', ['Wordbill'])).toBe(4);
    expect(firstMention('Wordbills are…', ['Wordbill'])).toBe(-1);
    expect(firstMention('see wordbill.example', ['wordbill.example'])).toBe(4);
  });

  test('named, cited, its place among the products, the competitors and the cited sites', () => {
    const s = scoreAnswer(
      { text: 'Ledgerly is general; Wordbill counts words. Tallybook too.', citations: [{ domain: 'ledgerly.example' }, { domain: 'docs.wordbill.example' }, { domain: 'ledgerly.example' }] },
      scoring,
    );
    expect(s).toEqual({ mentioned: true, cited: true, position: 2, competitorsNamed: ['Ledgerly', 'Tallybook'], citedDomains: ['ledgerly.example', 'docs.wordbill.example'], citedUrls: [] });
  });

  test('in an inflecting language, a name with a changed ending still counts', () => {
    const cs = { ...scoring, inflect: true };
    expect(scoreAnswer({ text: 'Faktury ve Wordbillu zaberou minutu.', citations: [] }, cs).mentioned).toBe(true);
    expect(scoreAnswer({ text: 'Faktury ve Wordbillu zaberou minutu.', citations: [] }, scoring).mentioned).toBe(false);
    expect(firstMention('S Ledgerlym to jde taky.', ['Ledgerly'], { inflect: true })).toBe(2);
  });

  test("any of the product's own domains counts as cited", () => {
    expect(scoreAnswer({ text: 'x', citations: [{ domain: 'app.wordbill.example' }] }, { ...scoring, domains: ['app.wordbill.example'] }).cited).toBe(true);
    expect(scoreAnswer({ text: 'x', citations: [{ domain: 'wordbill.example' }] }, { ...scoring, domains: [] }).cited).toBe(false);
  });

  test('a competitor cited but not named still counts; the product unnamed has no place', () => {
    expect(scoreAnswer({ text: 'Use an app.', citations: [{ domain: 'ledgerly.example' }] }, scoring)).toEqual({ mentioned: false, cited: false, position: null, competitorsNamed: ['Ledgerly'], citedDomains: ['ledgerly.example'], citedUrls: [] });
  });
});

describe('a week', () => {
  test('the plan leaves out what is answered, unless forced', () => {
    const questions = [{ id: 'q01' }, { id: 'q02' }];
    expect(plan({ questions, assistants: ['claude'], answered: new Set(['claude/q01']), force: false }).map((p) => p.question.id)).toEqual(['q02']);
    expect(plan({ questions, assistants: ['claude'], answered: new Set(['claude/q01']), force: true })).toHaveLength(2);
  });

  test('a failed answer is kept as failed, unscored', () => {
    const rec = aiRecord({ week: 'w', takenAt: 'd', set: { version: 3 }, skipped: [], scoring, answers: [{ questionId: 'q01', kind: 'brand', assistant: 'gemini', model: 'm', error: 'gemini: HTTP 500' }] });
    expect(rec.results[0]).toMatchObject({ error: 'gemini: HTTP 500', mentioned: null });
    expect(rec.questionsVersion).toBe(3);
  });
});

describe('run against the fixture', () => {
  test('asks 24, one fails, and the next run asks only that one again', () => {
    const { dir, env, ctx } = makeProject();
    let r = run(['ai-check'], { cwd: dir, env });
    expect(r.stderr).toBe('');
    expect(r.stdout.trim()).toBe('AI check 2026-W51: named in 12 of 23 answers (24 asked now, 1 failed)');
    const rec = JSON.parse(readFileSync(join(ctx.historyDir, '2026-W51', 'ai.json'), 'utf8'));
    expect(rec.assistants).toEqual(['chatgpt', 'claude', 'gemini', 'perplexity']);
    expect(rec.results.find((x) => x.question === 'q01' && x.assistant === 'chatgpt')).toMatchObject({ mentioned: true, cited: true, position: 2, competitorsNamed: ['Ledgerly', 'Tallybook'] });
    expect(rec.results.find((x) => x.question === 'q05' && x.assistant === 'perplexity').error).toMatch(/^perplexity: HTTP 500/);
    const raw = JSON.parse(readFileSync(join(ctx.historyDir, '2026-W51', 'answers', 'claude', 'q04.json'), 'utf8'));
    expect(raw).toMatchObject({ questionId: 'q04', kind: 'problem', assistant: 'claude', model: 'claude-sonnet-5-5' });
    r = run(['ai-check'], { cwd: dir, env });
    expect(r.stdout.trim()).toBe('AI check 2026-W51: named in 12 of 23 answers (1 asked now, 1 failed)');
  });

  test('an assistant without a key is left out and named', () => {
    const { dir, env, ctx } = makeProject();
    delete env.GEMINI_API_KEY;
    run(['ai-check'], { cwd: dir, env });
    const rec = JSON.parse(readFileSync(join(ctx.historyDir, '2026-W51', 'ai.json'), 'utf8'));
    expect(rec.assistants).not.toContain('gemini');
    expect(rec.skipped).toEqual([{ assistant: 'gemini', why: 'no GEMINI_API_KEY' }]);
  });

  test('the model can be overridden per assistant', () => {
    const { dir, env, ctx } = makeProject();
    run(['ai-check'], { cwd: dir, env: { ...env, DISCOVERY_HARNESS_MODEL_CLAUDE: 'claude-haiku-5-5' } });
    expect(JSON.parse(readFileSync(join(ctx.historyDir, '2026-W51', 'answers', 'claude', 'q01.json'), 'utf8')).model).toBe('claude-haiku-5-5');
  });

  test('no keys at all: nothing is asked', () => {
    const { dir, env } = makeProject({ keys: false });
    const r = run(['ai-check'], { cwd: dir, env });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/no assistant in the settings has a key/);
  });
});
