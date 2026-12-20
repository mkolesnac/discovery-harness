/**
 * research: the protocol's form written and read back, its rules (pure): a buyer
 * question with evidence, a method and first-hand material, a sample one may show,
 * variants and measures named before a study runs, limits never past the plugin's, the
 * ceiling; then write, approve, a change voiding the approval, and the evidence.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, describe, expect, test } from 'vitest';

import { DEFAULTS } from '../../lib/defaults.mjs';
import { approveText, checkProtocol, fingerprint, formatProtocol, isApproved, parseProtocol, stepKind } from '../../lib/research.mjs';
import { FIXTURE, cleanup, makeProject, run } from '../../tests/helpers.mjs';

afterAll(cleanup);

const TUTORIAL = JSON.parse(readFileSync(join(FIXTURE, 'research-tutorial.json'), 'utf8'));
const STUDY = JSON.parse(readFileSync(join(FIXTURE, 'research-study.json'), 'utf8'));
const CTX = { questionIds: ['q01', 'q02', 'q04'], articlesRoute: '/blog', sitePages: ['/', '/pricing', '/blog/invoice-per-word'], samples: [{ name: 'redo', command: 'redo {input} {out}' }], maxLimits: DEFAULTS.researchLimits, maxSteps: DEFAULTS.researchMaxSteps, appFiles: ['package.json', 'src/invoice.js'] };

describe('the form', () => {
  test('written and read back, with the same fingerprint', () => {
    const p = { ...TUTORIAL, language: 'en', written: '2026-12-17' };
    const text = formatProtocol(p, { product: 'Wordbill' });
    expect(text).toContain('Research protocol for Wordbill\'s site, written 2026-12-17. Kind: tutorial.');
    expect(text).toContain('- Approved: not yet');
    expect(text).toContain('1. above: Bill a 600-word job, above the minimum. It runs `node -e');
    const back = parseProtocol(text);
    expect(back).toMatchObject({ kind: 'tutorial', route: TUTORIAL.route, written: '2026-12-17', approved: null });
    expect(back.steps).toEqual(TUTORIAL.steps);
    expect(fingerprint(back)).toBe(fingerprint(p));
  });

  test('approved, and no longer approved once changed', () => {
    const text = approveText(formatProtocol({ ...TUTORIAL, language: 'en', written: '2026-12-17' }, { product: 'Wordbill' }), '2026-12-18');
    const p = parseProtocol(text);
    expect(p.approved).toEqual({ date: '2026-12-18', fingerprint: fingerprint(p) });
    expect(isApproved(p)).toBe(true);
    expect(isApproved({ ...p, method: 'Another method.' })).toBe(false);
  });

  test("a study's prompts are shown in full", () => {
    const text = formatProtocol({ ...STUDY, language: 'en', written: '2026-12-17' }, { product: 'Wordbill' });
    expect(text).toContain('## Variants');
    expect(text).toContain('   Write one HTML page: an invoice');
    expect(text).toContain('## What is measured');
  });

  test('a step is one kind', () => {
    expect(stepKind({ command: 'ls' })).toBe('command');
    expect(stepKind({ ask: 'claude', prompt: 'x' })).toBe('ask');
    expect(stepKind({ command: 'ls', ask: 'claude' })).toBe(null);
    expect(stepKind({})).toBe(null);
  });
});

describe('the rules', () => {
  test('the fixtures pass', () => {
    expect(checkProtocol(TUTORIAL, CTX)).toEqual([]);
    expect(checkProtocol(STUDY, CTX)).toEqual([]);
  });

  test('a buyer question, evidence, what answers it now and first-hand material', () => {
    const e = checkProtocol({ ...TUTORIAL, questionId: 'q99', evidence: '', ranksNow: [], firstHand: ' ', method: '' }, CTX);
    expect(e).toContain('q99 is not a question of the set');
    expect(e.some((x) => x.startsWith('"Why it is worth it" is empty'))).toBe(true);
    expect(e.some((x) => x.startsWith('"What answers it now" is empty'))).toBe(true);
    expect(e.some((x) => x.startsWith('"What only a run can show" is empty'))).toBe(true);
    expect(e.some((x) => x.startsWith('the method is empty'))).toBe(true);
  });

  test('one level under the articles folder, and no page the site has', () => {
    expect(checkProtocol({ ...TUTORIAL, route: '/blog/guides/deep' }, CTX).some((x) => x.includes('not directly in the articles folder'))).toBe(true);
    expect(checkProtocol({ ...TUTORIAL, route: '/blog/invoice-per-word' }, CTX)).toContain('/blog/invoice-per-word is a page the site has already');
  });

  test('a tutorial runs two steps at least, and depends only on files of the app', () => {
    expect(checkProtocol({ ...TUTORIAL, steps: TUTORIAL.steps.slice(0, 1) }, CTX).some((x) => x.startsWith('a tutorial runs two steps at least'))).toBe(true);
    expect(checkProtocol({ ...TUTORIAL, dependsOn: ['src/gone.js'] }, CTX)).toContain('dependsOn: src/gone.js is not a file of the app');
  });

  test("a command step says what it may cost on the owner's accounts", () => {
    expect(checkProtocol({ ...TUTORIAL, limits: { steps: 5 } }, CTX).some((x) => x.startsWith('limits.estimate'))).toBe(true);
  });

  test("a study names its variants and measures first, and each variant runs", () => {
    const e = checkProtocol({ ...STUDY, variants: STUDY.variants.slice(0, 1), measures: [], steps: STUDY.steps.map((s) => (s.id === 'ask-gemini' ? { ...s, variant: undefined } : s)) }, CTX);
    expect(e.some((x) => x.startsWith('a study compares two variants at least'))).toBe(true);
    expect(e.some((x) => x.startsWith('a study names what it measures'))).toBe(true);
    expect(e).toContain('step ask-gemini: in a study every step that runs or reads something belongs to a variant');
    expect(e).toContain('step shot-gemini: the variant "gemini" is none of the protocol\'s');
  });

  test('a case study runs the product on a sample one may show, before and after', () => {
    const base = { ...TUTORIAL, kind: 'case', dependsOn: undefined, steps: [{ id: 'before', does: 'The site before', shoot: { name: 'before.png', url: 'https://old.example/' } }, { id: 'redo', does: 'Redo it', sample: 'redo', input: 'https://old.example/' }, { id: 'after', does: 'The site after', shoot: { name: 'after.png', step: 'redo', file: 'index.html' } }] };
    expect(checkProtocol(base, CTX).some((x) => x.startsWith('a case study says what its sample is'))).toBe(true);
    expect(checkProtocol({ ...base, sample: { kind: 'permission', what: 'Old Example\'s site' } }, CTX).some((x) => x.startsWith("a third party's sample is shown only with their permission"))).toBe(true);
    expect(checkProtocol({ ...base, sample: { kind: 'made', what: 'A dated one-page site built for this piece' } }, CTX)).toEqual([]);
    expect(checkProtocol({ ...base, sample: { kind: 'own', what: 'x' }, steps: base.steps.map((s) => (s.sample ? { ...s, sample: 'other' } : s)) }, CTX).some((x) => x.includes('the settings have no sample command "other"'))).toBe(true);
  });

  test("limits never past the plugin's", () => {
    expect(checkProtocol({ ...STUDY, limits: { usd: 500 } }, CTX)).toContain(`limits.usd: 500 dollars of model calls, past the plugin's limit (${DEFAULTS.researchLimits.usd})`);
  });

  test('the ceiling', () => {
    expect(checkProtocol(TUTORIAL, { ...CTX, researchInWindow: 1, maxResearch: 1, windowWeeks: 4 }).some((x) => x.includes('the ceiling (1)'))).toBe(true);
    expect(checkProtocol(TUTORIAL, { ...CTX, pagesInWindow: 2, maxNewPages: 2, windowWeeks: 4 }).some((x) => x.includes('new page(s) were briefed'))).toBe(true);
  });
});

describe('end to end', () => {
  const { dir, env } = makeProject();

  test('the evidence before any protocol', () => {
    const r = run(['research'], { cwd: dir, env });
    expect(r.stderr).toBe('');
    const out = JSON.parse(r.stdout);
    expect(out.ceiling).toMatchObject({ maxResearch: 1, begun: 0, left: 1 });
    expect(out.protocols).toEqual([]);
    expect(out.questions.map((q) => q.id)).toContain('q02');
  });

  test('written, approved, and voided by a change', () => {
    let r = run(['research', 'protocol'], { cwd: dir, env, input: JSON.stringify(TUTORIAL) });
    expect(r.stderr).toBe('');
    expect(r.stdout).toContain('wrote the protocol minimum-fee-walkthrough');
    r = run(['research', 'show', 'minimum-fee-walkthrough'], { cwd: dir, env });
    expect(JSON.parse(r.stdout)).toMatchObject({ approved: false, kind: 'tutorial', language: 'en' });
    r = run(['research', 'approve', 'minimum-fee-walkthrough'], { cwd: dir, env });
    expect(r.stdout).toContain("recorded the owner's yes");
    expect(JSON.parse(run(['research', 'show', 'minimum-fee-walkthrough'], { cwd: dir, env }).stdout)).toMatchObject({ approved: true, approvedOn: '2026-12-17' });

    // An edit by hand to the JSON voids the approval.
    const path = join(dir, 'discovery', 'research', 'minimum-fee-walkthrough.md');
    writeFileSync(path, readFileSync(path, 'utf8').replace('"minutes": 2', '"minutes": 3'));
    expect(JSON.parse(run(['research', 'show', 'minimum-fee-walkthrough'], { cwd: dir, env }).stdout)).toMatchObject({ approved: false, changedSinceApproved: true });

    // Written again through the tool, it waits for a yes again, and keeps the day it was begun.
    r = run(['research', 'protocol', '--date', '2026-12-18'], { cwd: dir, env, input: JSON.stringify(TUTORIAL) });
    expect(r.stdout).toContain("waits for the owner's yes again");
    expect(JSON.parse(run(['research', 'show', 'minimum-fee-walkthrough'], { cwd: dir, env }).stdout)).toMatchObject({ approved: false, written: '2026-12-17' });
  });

  test('a second piece in the window is refused: the ceiling', () => {
    const r = run(['research', 'protocol'], { cwd: dir, env, input: JSON.stringify(STUDY) });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('research piece(s) were begun in the last 4 week(s), the ceiling (1)');
    expect(JSON.parse(run(['research'], { cwd: dir, env }).stdout).ceiling).toMatchObject({ begun: 1, left: 0 });
  });

  test('a broken protocol is refused, naming each problem', () => {
    const r = run(['research', 'protocol'], { cwd: dir, env, input: JSON.stringify({ kind: 'essay' }) });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('the kind "essay" is none of tutorial, case, study');
  });

  test('used wrongly', () => {
    expect(run(['research', 'approve'], { cwd: dir, env }).status).toBe(2);
    expect(run(['research', 'show', 'nothing'], { cwd: dir, env }).status).toBe(1);
    expect(run(['research', 'nonsense'], { cwd: dir, env }).status).toBe(2);
  });
});
