/**
 * research run: the pure half (a sample command filled in and quoted, output kept to
 * its end, a reported cost, the page in a model's answer, the worst a call may cost,
 * which steps a failure stops), then runs end to end: a tutorial's commands, a study's
 * model calls with their cost counted and its pages screenshotted by the stand-in
 * browser, a case study's sample command, an analysis's public records, and the
 * refusals: no approval, a change since, a second run without --again.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, describe, expect, test } from 'vitest';

import { answerFile, costOf, fillSample, reportedCost, shellQuote, stoppedBy, tail, worstCost } from '../../lib/run.mjs';
import { checkProtocol } from '../../lib/research.mjs';
import { DEFAULTS } from '../../lib/defaults.mjs';
import { FIXTURE, PLUGIN_ROOT, cleanup, makeProject, run } from '../../tests/helpers.mjs';

afterAll(cleanup);

const load = (n) => JSON.parse(readFileSync(join(FIXTURE, n), 'utf8'));
const TUTORIAL = load('research-tutorial.json');
const STUDY = load('research-study.json');
const ANALYSIS = load('research-analysis.json');
const BROWSER = join(PLUGIN_ROOT, 'tests', 'fixtures', 'fake-browser.mjs');

function approved(p, env, dir) {
  const w = run(['research', 'protocol'], { cwd: dir, env, input: JSON.stringify(p) });
  expect(w.stderr).toBe('');
  const slug = /wrote the protocol (\S+)/.exec(w.stdout)[1];
  expect(run(['research', 'approve', slug], { cwd: dir, env }).status).toBe(0);
  return slug;
}

describe('the pure half', () => {
  test('a sample command, filled in and quoted', () => {
    expect(shellQuote("it's", 'linux')).toBe(`'it'\\''s'`);
    expect(shellQuote('a "b"', 'win32')).toBe('"a ""b"""');
    expect(fillSample('redo {input} --out {out}', { input: 'https://x.example/', out: '/tmp/o' }, 'linux')).toBe("redo 'https://x.example/' --out '/tmp/o'");
  });

  test('output kept to its end, and a cost a command reports', () => {
    expect(tail('abcdef', 3)).toEqual({ text: 'def', cut: true });
    expect(tail('ab', 3)).toEqual({ text: 'ab', cut: false });
    expect(reportedCost('done\ncost-usd: 0.10\ncost-usd: 0.42\n')).toBe(0.42);
    expect(reportedCost('it cost-usd: 3')).toBeNull();
  });

  test("the page in a model's answer", () => {
    expect(answerFile('Here:\n```html\n<p>x</p>\n```\nDone.', 'index.html')).toBe('<p>x</p>\n');
    expect(answerFile('Sure. <!DOCTYPE html><html></html>', 'index.html')).toBe('<!DOCTYPE html><html></html>');
    expect(answerFile('# notes', 'answer.md')).toBe('# notes');
  });

  test('what a call costs, and the most it may', () => {
    expect(costOf({ input: 1000, output: 2000 }, { input: 2, output: 10 })).toBe(0.022);
    expect(worstCost('x'.repeat(300), 16000, { input: 2, output: 10 })).toBe(costOf({ input: 150, output: 16000 }, { input: 2, output: 10 }));
  });

  test('a failure stops the rest of a tutorial, and only its own variant in a study', () => {
    expect(stoppedBy(TUTORIAL, TUTORIAL.steps[0])).toEqual(['below']);
    expect(stoppedBy(STUDY, STUDY.steps[0])).toEqual(['shot-claude']);
  });

  test("an analysis reads public records alone, names whom it is about, and says how it treats people", () => {
    const ctx = { questionIds: ['q02'], articlesRoute: '/blog', maxLimits: DEFAULTS.researchLimits, maxSteps: DEFAULTS.researchMaxSteps, maxReads: DEFAULTS.researchMaxReads };
    expect(checkProtocol(ANALYSIS, ctx)).toEqual([]);
    const e = checkProtocol({ ...ANALYSIS, people: '', subjects: [], steps: [{ ...ANALYSIS.steps[0], read: { url: ANALYSIS.steps[0].read.url } }, { id: 'x', does: 'Run it', command: 'ls' }] }, ctx);
    expect(e.some((x) => x.startsWith('an analysis says how it treats the people'))).toBe(true);
    expect(e.some((x) => x.startsWith('an analysis names the organisations'))).toBe(true);
    expect(e.some((x) => x.includes('an analysis reads public records alone'))).toBe(true);
    expect(e).toContain('step x: an analysis reads public records and runs nothing');
    expect(e).toContain('an analysis of real cases reads two public records at least');
  });
});

describe('end to end', () => {
  test('a tutorial: refused until approved, then every command run in its own folder, the keys kept from it', () => {
    const { dir, env } = makeProject();
    const w = run(['research', 'protocol'], { cwd: dir, env, input: JSON.stringify({ ...TUTORIAL, steps: [...TUTORIAL.steps, { id: 'keys', does: 'Show no key', command: 'node -e "console.log(String(!!process.env.ANTHROPIC_API_KEY))"' }] }) });
    expect(w.stderr).toBe('');
    let r = run(['research', 'run', 'minimum-fee-walkthrough'], { cwd: dir, env });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('is not approved: nothing runs before the owner says yes');
    run(['research', 'approve', 'minimum-fee-walkthrough'], { cwd: dir, env });
    r = run(['research', 'run', 'minimum-fee-walkthrough'], { cwd: dir, env });
    expect(r.stderr).toBe('');
    const out = JSON.parse(r.stdout);
    expect(out).toMatchObject({ attempt: 1, ok: true, spentUsd: 0 });
    const rec = JSON.parse(readFileSync(join(dir, '.discovery-harness', 'research', 'minimum-fee-walkthrough', 'attempt-1', 'run.json'), 'utf8'));
    expect(rec.steps.map((s) => [s.id, s.ok, s.exit, s.stdout.trim()])).toEqual([['above', true, 0, 'total 60'], ['below', true, 0, 'total 40'], ['keys', true, 0, 'false']]);

    r = run(['research', 'run', 'minimum-fee-walkthrough'], { cwd: dir, env });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('ran already on 2026-12-17 (attempt 1): --again');
    r = run(['research', 'run', 'minimum-fee-walkthrough', '--again'], { cwd: dir, env });
    expect(JSON.parse(r.stdout)).toMatchObject({ attempt: 2, attemptsOfThisProtocol: 2 });
    expect(JSON.parse(run(['research', 'show', 'minimum-fee-walkthrough'], { cwd: dir, env }).stdout).attempts.map((a) => a.attempt)).toEqual([1, 2]);
  });

  test('a failed step is recorded, and the steps after it in a tutorial are not run', () => {
    const { dir, env } = makeProject();
    const slug = approved({ ...TUTORIAL, steps: [{ id: 'fails', does: 'Fail', command: 'node -e "process.exit(3)"' }, ...TUTORIAL.steps] }, env, dir);
    const r = run(['research', 'run', slug], { cwd: dir, env });
    expect(r.status).toBe(1);
    const out = JSON.parse(r.stdout);
    expect(out.steps.map((s) => [s.id, s.ok, s.why])).toEqual([['fails', false, 'it exited with 3'], ['above', false, 'not run: step fails failed'], ['below', false, 'not run: step fails failed']]);
  });

  test("a study: each model asked by the plugin, its cost counted, its page served and screenshotted with its checks", () => {
    const { dir, env } = makeProject();
    const slug = approved(STUDY, env, dir);
    const r = run(['research', 'run', slug], { cwd: dir, env: { ...env, DISCOVERY_HARNESS_BROWSER: BROWSER } });
    expect(r.stderr).toBe('');
    const out = JSON.parse(r.stdout);
    expect(out.ok).toBe(true);
    const ask = out.steps.find((s) => s.id === 'ask-claude');
    expect(ask).toMatchObject({ model: 'claude-sonnet-5-5', usage: { input: 40, output: 900 }, costUsd: costOf({ input: 40, output: 900 }, { input: 2, output: 10 }) });
    expect(out.steps.find((s) => s.id === 'ask-gemini').usage).toEqual({ input: 38, output: 1000 });
    expect(out.spentUsd).toBeGreaterThan(0);
    const attempt = join(dir, '.discovery-harness', 'research', slug, 'attempt-1');
    expect(readFileSync(join(attempt, 'out', 'ask-claude', 'index.html'), 'utf8')).toMatch(/^<!DOCTYPE html>.*\(claude\)/);
    expect(existsSync(join(attempt, 'shots', 'claude.png'))).toBe(true);
    expect(out.steps.find((s) => s.id === 'shot-gemini')).toMatchObject({ ok: true, step: 'ask-gemini', file: 'index.html', measured: { language: 'en', imagesWithoutAlt: 0 } });
  });

  test('a model with no price known is not asked: its cost could not be counted', () => {
    const { dir, env } = makeProject();
    const slug = approved(STUDY, env, dir);
    const r = run(['research', 'run', slug], { cwd: dir, env: { ...env, DISCOVERY_HARNESS_BROWSER: BROWSER, DISCOVERY_HARNESS_MODEL_CLAUDE: 'claude-other' } });
    const out = JSON.parse(r.stdout);
    expect(out.steps.find((s) => s.id === 'ask-claude').why).toContain('no price is known for claude-other');
    expect(out.steps.find((s) => s.id === 'shot-claude')).toMatchObject({ ok: false, skipped: true });
    expect(out.steps.find((s) => s.id === 'shot-gemini').ok).toBe(true);
  });

  test("a case study: the settings' sample command run on its input, from the project root", () => {
    const { dir, env } = makeProject();
    const slug = approved({
      ...TUTORIAL,
      kind: 'case',
      route: '/blog/invoice-before-after',
      dependsOn: undefined,
      sample: { kind: 'made', what: 'An invented 300-word job, made for this piece' },
      steps: [
        { id: 'make', does: 'Make the invoice page', sample: 'invoice-page', input: '300' },
        { id: 'before', does: 'The job before', shoot: { name: 'before.png', url: 'https://wordbill.example/' } },
        { id: 'after', does: 'The invoice after', shoot: { name: 'after.png', step: 'make', file: 'index.html' } },
      ],
    }, env, dir);
    const r = run(['research', 'run', slug], { cwd: dir, env: { ...env, DISCOVERY_HARNESS_BROWSER: BROWSER } });
    expect(r.stderr).toBe('');
    const out = JSON.parse(r.stdout);
    expect(out.ok).toBe(true);
    expect(out.steps[0]).toMatchObject({ sample: 'invoice-page', input: '300', files: [{ path: 'index.html' }] });
    expect(readFileSync(join(dir, '.discovery-harness', 'research', slug, 'attempt-1', 'out', 'make', 'index.html'), 'utf8')).toContain('300 source words');
  });

  test('an analysis: each public record read and kept as it was, its words found, its subject named', () => {
    const { dir, env } = makeProject();
    const slug = approved(ANALYSIS, env, dir);
    let r = run(['research', 'run', slug], { cwd: dir, env });
    expect(r.stderr).toBe('');
    const out = JSON.parse(r.stdout);
    expect(out.steps[0]).toMatchObject({ id: 'decision', record: 'regulator', ok: true, status: 200, readOn: '2026-12-17', found: { '90 days': true, fined: true } });
    expect(readFileSync(join(dir, '.discovery-harness', 'research', slug, 'attempt-1', 'out', 'decision', 'page.txt'), 'utf8')).toContain('EUR 12,000');

    const { dir: dir2, env: env2 } = makeProject();
    const slug2 = approved({ ...ANALYSIS, steps: [{ ...ANALYSIS.steps[0], read: { ...ANALYSIS.steps[0].read, url: 'https://consumer-office.example/decisions/gone' } }, ANALYSIS.steps[1]], subjects: [{ name: 'Polyglot Bureau Ltd', step: 'ruling' }, { name: 'Lingua Partners', step: 'ruling' }] }, env2, dir2);
    r = run(['research', 'run', slug2], { cwd: dir2, env: env2 });
    expect(r.status).toBe(1);
    const steps = JSON.parse(r.stdout).steps;
    expect(steps[0]).toMatchObject({ ok: false, why: 'it answers 404' });
    expect(steps[1]).toMatchObject({ ok: false, why: 'the record does not name Lingua Partners' });
  });

  test('a protocol changed after its approval does not run', () => {
    const { dir, env } = makeProject();
    const slug = approved(ANALYSIS, env, dir);
    run(['research', 'protocol'], { cwd: dir, env, input: JSON.stringify({ ...ANALYSIS, method: 'Another method.' }) });
    const r = run(['research', 'run', slug], { cwd: dir, env });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('is not approved');
  });
});
