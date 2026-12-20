/**
 * A regulatory explainer (part 7's fifth kind): its protocol's rules (the instrument,
 * its region, its official text, each obligation with its article, each deadline), its
 * own ceiling, its brief held to the text the run read, and the watch list reading that
 * text again each week, so a change proposes an update to the page.
 */
import { copyFileSync, cpSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, describe, expect, test } from 'vitest';

import { checkPage } from '../../lib/brief.mjs';
import { DEFAULTS } from '../../lib/defaults.mjs';
import { checkProtocol, formatProtocol, parseProtocol } from '../../lib/research.mjs';
import { DRAFT, FIXTURE, cleanup, makeProject, run, tempDir } from '../../tests/helpers.mjs';

afterAll(cleanup);

const load = (n) => JSON.parse(readFileSync(join(FIXTURE, n), 'utf8'));
const EXPLAINER = load('research-explainer.json');
const BRIEF = load('brief.json');
const WATCH = load('watch.json');
const ctx = { questionIds: ['q02'], articlesRoute: '/blog', maxLimits: DEFAULTS.researchLimits, maxSteps: DEFAULTS.researchMaxSteps, maxReads: DEFAULTS.researchMaxReads, regions: ['US'] };

const CLAIMS = [
  { text: 'Rule 2026-131 takes effect on February 1, 2027.', run: { step: 'text' } },
  { text: 'Under Section 4, a business reports each payment within 30 days of making it.', run: { step: 'text' } },
  { text: 'Under Section 7, the first reports are due by 2027-03-02.', run: { step: 'text' } },
];
const DISCLAIMER = 'This page explains the rule in plain words; it is not legal advice.';
const EXPLAINER_BRIEF = { ...BRIEF, route: EXPLAINER.route, research: { protocol: 'contractor-payment-rule', attempt: 1, screenshots: [], disclaimer: DISCLAIMER, claims: CLAIMS } };

describe('the protocol', () => {
  test('the fixture keeps the rules, and its text says the law, who it affects, and every obligation and date', () => {
    expect(checkProtocol(EXPLAINER, ctx)).toEqual([]);
    const text = formatProtocol({ ...EXPLAINER, language: 'en', written: '2026-12-24', limits: { steps: 20, minutes: 30, usd: 10 } }, { product: 'Wordbill' });
    expect(text).toContain('## The law it explains');
    expect(text).toContain('- Rule on reporting payments to independent contractors (Rule 2026-131), US: adopted 2026-12-18, in force from 2027-02-01. Its official text is read in step text.');
    expect(text).toContain('- Obligation (Section 4, step text): Report each payment within 30 days of making it.');
    expect(text).toContain('- Deadline 2027-03-02 (step text): The first reports are due.');
    expect(parseProtocol(text).instrument).toEqual(EXPLAINER.instrument);
  });

  test('a law of the regions, from its official text, each obligation with its article, nothing run', () => {
    const p = {
      ...EXPLAINER,
      instrument: { name: '', reference: '', region: 'CZ', adopted: '2027-02-01', inForce: '2026-12-01', text: 'guide' },
      affected: '',
      obligations: [{ text: 'Report it.', article: '', step: 'nowhere' }],
      deadlines: [{ date: '1 March', what: 'Reports.', step: 'text' }],
      steps: [...EXPLAINER.steps, { id: 'guide', does: 'Read the guidance', read: { url: 'https://revenue.example/guide' } }, { id: 'x', does: 'Run it', command: 'ls' }],
      sample: { kind: 'made', what: 'x' },
    };
    expect(checkProtocol(p, ctx)).toEqual(expect.arrayContaining([
      'step guide: an explainer reads official texts and public guidance alone: say which kind this one is (regulator, court, official, organisation)',
      'step x: an explainer reads the official text and runs nothing',
      'an explainer names the law, rule or guidance it explains (instrument.name)',
      "an explainer gives the instrument's official reference (instrument.reference: its number, as the journal publishes it)",
      'instrument.inForce is before instrument.adopted',
      'the instrument is CZ law, and the product is sold in US: an explainer is of a law that applies to its buyers',
      'instrument.text: step guide reads a page, and the law is explained from its official text (record "official")',
      'an explainer says who the law affects (affected), as its text says',
      'the obligation "Report it.": name its article (Article 8, § 9)',
      'the obligation "Report it.": name the read step of the text that sets it (step)',
      'the deadline "Reports.": its date is YYYY-MM-DD, as the text sets it',
      'an explainer has no sample: it rests on the official text',
    ]));
    expect(checkProtocol({ ...EXPLAINER, instrument: { ...EXPLAINER.instrument, region: 'CZ' } }, { ...ctx, regions: ['global'] })).toEqual([]);
  });

  test('explainers have a ceiling of their own, within the new pages', () => {
    expect(checkProtocol(EXPLAINER, { ...ctx, researchInWindow: 1, maxResearch: 1, explainersInWindow: 0, maxExplainers: 1 })).toEqual([]);
    expect(checkProtocol(EXPLAINER, { ...ctx, explainersInWindow: 1, maxExplainers: 1 })).toEqual(['1 explainer(s) were begun in the last 1 week(s), the ceiling (1); the ceiling is the most, never a target']);
    expect(checkProtocol(EXPLAINER, { ...ctx, pagesInWindow: 2, maxNewPages: 2 })).toEqual(['2 new page(s) were briefed in the last 1 week(s), the ceiling (2)']);
  });

  test('the page says it is not legal advice', () => {
    const b = { ...EXPLAINER_BRIEF, language: 'en' };
    const page = `${DRAFT}\n${CLAIMS.map((c) => c.text).join(' ')}\n`;
    expect(checkPage(`${page}\n${DISCLAIMER}\n`, b)).toEqual([]);
    expect(checkPage(page, b)).toContain(`the page does not say that it is not legal advice: "${DISCLAIMER.slice(0, 60)}"`);
  });
});

describe('end to end', () => {
  test('approved, run, briefed on the text it read, and read again by the watch list', () => {
    const { dir, env } = makeProject();
    let r = run(['research', 'protocol'], { cwd: dir, env, input: JSON.stringify(EXPLAINER) });
    expect(r.stderr).toBe('');
    expect(JSON.parse(run(['research'], { cwd: dir, env }).stdout).ceiling).toMatchObject({ maxExplainers: 1, explainersBegun: 1, explainersLeft: 0, begun: 0 });
    run(['research', 'approve', 'contractor-payment-rule'], { cwd: dir, env });
    expect(run(['research', 'run', 'contractor-payment-rule'], { cwd: dir, env }).status).toBe(0);

    const { disclaimer, ...noDisclaimer } = EXPLAINER_BRIEF.research;
    const claims = CLAIMS;
    r = run(['brief', 'write'], { cwd: dir, env, input: JSON.stringify({ ...EXPLAINER_BRIEF, research: { ...noDisclaimer, claims: [CLAIMS[1]] } }) });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('no claim names the instrument\'s reference (Rule 2026-131)');
    expect(r.stderr).toContain('no claim on the official text (step text) says the day it takes effect (2027-02-01)');
    expect(r.stderr).toContain('the deadline 2027-03-02 has no claim on step text giving its date');
    expect(r.stderr).toContain("an explainer says, in the buyers' language, that it is not legal advice (research.disclaimer)");

    r = run(['brief', 'write'], { cwd: dir, env, input: JSON.stringify({ ...EXPLAINER_BRIEF, research: { ...EXPLAINER_BRIEF.research, claims: claims } }) });
    expect(r.stderr).toBe('');
    expect(readFileSync(join(dir, 'discovery', 'briefs', 'contractor-payment-rule.md'), 'utf8')).toContain(`- Disclaimer: ${DISCLAIMER}`);

    // The watch list reads the text again each week: unchanged, then changed.
    run(['watch', 'write'], { cwd: dir, env, input: JSON.stringify(WATCH) });
    expect(run(['watch', 'check'], { cwd: dir, env }).stdout).toContain('read again the official text of 1 explainer(s): 0 changed');
    const replay = tempDir('dsh-replay-');
    cpSync(join(FIXTURE, 'recordings'), replay, { recursive: true });
    copyFileSync(join(FIXTURE, 'recordings', 'later', 'watch-later.json'), join(replay, '0-watch-later.json'));
    const recs = JSON.parse(readFileSync(join(replay, 'watch.json'), 'utf8'));
    const text = recs.find((x) => x.match.url === 'https://notices.example/2026/131/text');
    writeFileSync(join(replay, '0-text-amended.json'), JSON.stringify([{ ...text, body: text.body.replace('within 30 days', 'within 15 days') }]));
    const env2 = { ...env, DISCOVERY_HARNESS_REPLAY: replay, DISCOVERY_HARNESS_TODAY: '2026-12-24' };
    expect(run(['watch', 'check'], { cwd: dir, env: env2 }).stdout).toContain('read again the official text of 1 explainer(s): 1 changed');
    run(['report'], { cwd: dir, env: env2 });
    expect(readFileSync(join(dir, '.discovery-harness', 'history', '2026-W52', 'report.md'), 'utf8')).toContain('- The official text of Rule on reporting payments to independent contractors (Rule 2026-131), which /blog/contractor-payment-rule explains, changed since it was read on 2026-12-17. The weekly run you type reads it again and proposes an update to the page.');
  });

  test('a deadline that is not in the text it read is refused', () => {
    const { dir, env } = makeProject();
    const p = { ...EXPLAINER, deadlines: [{ date: '2027-04-15', what: 'The first reports are due.', step: 'text' }] };
    run(['research', 'protocol'], { cwd: dir, env, input: JSON.stringify(p) });
    run(['research', 'approve', 'contractor-payment-rule'], { cwd: dir, env });
    run(['research', 'run', 'contractor-payment-rule'], { cwd: dir, env });
    const r = run(['brief', 'write'], { cwd: dir, env, input: JSON.stringify({ ...EXPLAINER_BRIEF, research: { ...EXPLAINER_BRIEF.research, claims: [CLAIMS[0], CLAIMS[1], { text: 'The first reports are due on 2027-04-15.', run: { step: 'text' } }] } }) });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('the deadline 2027-04-15 is not in the text step text read: a date comes from the text, never from memory');
  });
});
