/**
 * rescore: after the competitors change, the stored answers count again without any
 * assistant being asked (the replay would fail a request it has no recording for).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, expect, test } from 'vitest';

import { cleanup, makeProject, run } from '../../tests/helpers.mjs';

afterAll(cleanup);

test('a new competitor is counted in the answers already stored', () => {
  const { dir, env, ctx } = makeProject();
  run(['ai-check'], { cwd: dir, env });
  const settingsPath = join(dir, 'discovery-harness.json');
  const s = JSON.parse(readFileSync(settingsPath, 'utf8'));
  s.competitors = [{ name: 'Ledgerly', domain: 'ledgerly.example' }];
  s.product.aliases = [];
  writeFileSync(settingsPath, JSON.stringify(s));
  const r = run(['rescore'], { cwd: dir, env: { ...env, DISCOVERY_HARNESS_REPLAY: join(dir, 'no-recordings') } });
  expect(r.stderr).toBe('');
  // Perplexity's q02 named the product only as "WordBill", but "Wordbill" matches it, case aside.
  expect(r.stdout.trim()).toBe('2026-W51: named in 12 → 12 answers');
  const rec = JSON.parse(readFileSync(join(ctx.historyDir, '2026-W51', 'ai.json'), 'utf8'));
  expect(rec.competitors).toEqual(['Ledgerly']);
  expect(rec.results.some((x) => x.competitorsNamed.includes('Tallybook'))).toBe(false);
});

test('nothing stored: says so', () => {
  const { dir, env } = makeProject();
  expect(run(['rescore'], { cwd: dir, env }).stdout.trim()).toBe('no stored answers to score');
});
