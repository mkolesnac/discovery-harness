/**
 * brief-check: a brief that keeps the rules, one that does not, its sources fetched
 * (from the recordings), and a page against its brief.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, expect, test } from 'vitest';

import { formatBrief } from '../../lib/brief.mjs';
import { FIXTURE, cleanup, makeProject, run } from '../../tests/helpers.mjs';

afterAll(cleanup);

const BRIEF = JSON.parse(readFileSync(join(FIXTURE, 'brief.json'), 'utf8'));

test('the fixture brief is ok; with --fetch, its source must answer', () => {
  const { dir, env } = makeProject();
  run(['brief', 'write'], { cwd: dir, env, input: JSON.stringify(BRIEF) });
  expect(run(['brief-check', 'per-word-minimum-fee'], { cwd: dir, env }).stdout.trim()).toBe('ok');
  const r = run(['brief-check', 'per-word-minimum-fee', '--fetch'], { cwd: dir, env });
  expect(r.status).toBe(1);
  expect(r.stdout).toMatch(/^the source https:\/\/translatorsforum\.example\/t\/minimum-fees does not answer/);
});

test('a brief edited by hand is caught', () => {
  const { dir, env } = makeProject();
  run(['brief', 'write'], { cwd: dir, env, input: JSON.stringify(BRIEF) });
  const path = join(dir, 'discovery', 'briefs', 'per-word-minimum-fee.md');
  writeFileSync(path, formatBrief({ ...BRIEF, language: 'en', unique: [{ text: 'Saves 5 hours.', fact: 'What it does' }] }, { product: 'Wordbill', written: '2026-12-17' }));
  const r = run(['brief-check', 'per-word-minimum-fee'], { cwd: dir, env });
  expect(r.status).toBe(1);
  expect(r.stdout.trim()).toBe('only "Saves 5 hours.": 5 is not in the record\'s "What it does"');
});

test('a page against its brief', () => {
  const { dir, env } = makeProject();
  run(['brief', 'write'], { cwd: dir, env, input: JSON.stringify(BRIEF) });
  const page = join(dir, 'page.txt');
  writeFileSync(page, 'Invoice per word. Wordbill applies each client\'s per-word rate and minimum fee. 9 in 10 agencies agree.');
  let r = run(['brief-check', 'per-word-minimum-fee', '--page', page], { cwd: dir, env });
  expect(r.status).toBe(1);
  expect(r.stdout.trim().split('\n')).toEqual([
    'the page states 9, which no claim of the brief holds',
    'the page states 10, which no claim of the brief holds',
    'the page leaves out what the page adds: "A worked job: the words times the rate come to less than the…": it is why the page exists',
  ]);
  writeFileSync(page, 'Wordbill applies each client\'s per-word rate and minimum fee. When the words times the rate come to less than the minimum fee, the invoice bills the minimum and shows the word count.');
  r = run(['brief-check', 'per-word-minimum-fee', '--page', page], { cwd: dir, env });
  expect(r.stdout.trim()).toBe('ok');
});
