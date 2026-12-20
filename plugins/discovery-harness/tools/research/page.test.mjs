/**
 * A research piece's page (part 7): the brief's research section written and read back,
 * its claims held to what the run recorded, what each kind owes the reader
 * (researchProblems), the draft on its branch with the run's record, screenshots and
 * files, and a published tutorial run again after the app changed.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, describe, expect, test } from 'vitest';

import { checkPage, formatBrief, parseBrief } from '../../lib/brief.mjs';
import { fingerprint, researchProblems } from '../../lib/research.mjs';
import { DRAFT, FIXTURE, cleanup, git, makeProject, run, tempDir } from '../../tests/helpers.mjs';

afterAll(cleanup);

const load = (n) => JSON.parse(readFileSync(join(FIXTURE, n), 'utf8'));
const BRIEF = load('brief.json');
const TUTORIAL = load('research-tutorial.json');
const STUDY = load('research-study.json');
const ANALYSIS = load('research-analysis.json');

const RESEARCH = {
  protocol: 'minimum-fee-walkthrough',
  attempt: 1,
  screenshots: [],
  claims: [
    { text: 'A 600-word job at $0.1 a word comes to a total of 60.', run: { step: 'above' } },
    { text: 'A 300-word job comes to 40, the minimum fee.', run: { step: 'below' } },
  ],
};
const TUTORIAL_BRIEF = { ...BRIEF, route: TUTORIAL.route, research: RESEARCH };
const PAGE = `${DRAFT}\nA 600-word job at $0.1 a word comes to a total of 60. A 300-word job comes to 40, the minimum fee.\n`;

describe('the form and the rules', () => {
  test('the research section written and read back', () => {
    const text = formatBrief({ ...TUTORIAL_BRIEF, language: 'en', research: { ...RESEARCH, sampleLine: 'The job is invented for this piece.', screenshots: ['a.png'] } }, { product: 'Wordbill', written: '2026-12-17' });
    expect(text).toContain('## What the research found');
    expect(text).toContain('1. A 600-word job at $0.1 a word comes to a total of 60. [run: above]');
    expect(parseBrief(text).research).toEqual({ ...RESEARCH, sampleLine: 'The job is invented for this piece.', screenshots: ['a.png'] });
  });

  test('a page shows only the screenshots the research took, and says what a made sample is', () => {
    const b = { ...TUTORIAL_BRIEF, language: 'en', research: { ...RESEARCH, screenshots: ['after.png'], sampleLine: 'The invoice is an invented sample made for this article.' } };
    expect(checkPage(`${PAGE}\nThe invoice is an invented sample made for this article.\n\n![After](after.png)\n`, b)).toEqual([]);
    const e = checkPage(`${PAGE}\n![A mockup](mockup.png)\n`, b);
    expect(e.some((x) => x.includes('mockup.png, which is none of the brief'))).toBe(true);
    expect(e.some((x) => x.startsWith('the page does not say what its sample is'))).toBe(true);
  });

  const steps = (list) => list.map((s) => ({ ok: true, ...s }));
  test('what each kind owes the reader', () => {
    const fp = (p) => fingerprint(p);
    const tutorial = { ...TUTORIAL, language: 'en', approved: null };
    tutorial.approved = { date: '2026-12-17', fingerprint: fp(tutorial) };
    const attempt = { attempt: 1, fingerprint: fp(tutorial), steps: steps([{ id: 'above', kind: 'command' }, { id: 'below', kind: 'command', ok: false, why: 'it exited with 1' }]) };
    const e = researchProblems({ ...TUTORIAL_BRIEF, research: { ...RESEARCH, claims: RESEARCH.claims.slice(0, 1) } }, { protocol: tutorial, attempt });
    expect(e).toContain('step below did not work (it exited with 1): a tutorial shows only steps that worked, so fix it and run again');
    expect(e).toContain('the tutorial leaves out step below: every step it ran is shown');
    expect(researchProblems(TUTORIAL_BRIEF, { protocol: { ...tutorial, method: 'changed' }, attempt: { ...attempt, steps: steps([{ id: 'above' }, { id: 'below' }]) } }).some((x) => x.includes('does not stand approved'))).toBe(true);

    const study = { ...STUDY, language: 'en' };
    study.approved = { date: '2026-12-17', fingerprint: fp(study) };
    const sAttempt = { attempt: 1, fingerprint: fp(study), steps: steps([{ id: 'ask-claude', kind: 'ask' }, { id: 'ask-gemini', kind: 'ask', ok: false, why: 'HTTP 500' }, { id: 'shot-claude', kind: 'shoot', name: 'claude.png' }, { id: 'shot-gemini', kind: 'shoot', name: 'gemini.png', ok: false, skipped: true }]) };
    const sb = { ...BRIEF, route: STUDY.route, questionId: 'q04', research: { protocol: 'ai-invoice-layouts', attempt: 1, screenshots: ['claude.png', 'gemini.png'], claims: [{ text: "Claude's page declares its language.", run: { step: 'shot-claude' } }] } };
    const se = researchProblems(sb, { protocol: study, attempt: sAttempt });
    expect(se).toContain('the variant gemini has no result on the page: a study reports every variant it named, the poor ones and the failed ones included');
    expect(se).toContain('the screenshot gemini.png was not taken: it failed');
    // A failed variant reported as failed is a result.
    expect(researchProblems({ ...sb, research: { ...sb.research, screenshots: ['claude.png'], claims: [...sb.research.claims, { text: 'Gemini gave no page: its API failed.', run: { step: 'ask-gemini' } }] } }, { protocol: study, attempt: sAttempt })).toEqual([]);

    const analysis = { ...ANALYSIS, language: 'en' };
    analysis.approved = { date: '2026-12-17', fingerprint: fp(analysis) };
    const aAttempt = { attempt: 1, fingerprint: fp(analysis), steps: steps([{ id: 'decision', kind: 'read' }, { id: 'ruling', kind: 'read' }]) };
    const ab = { ...BRIEF, route: ANALYSIS.route, research: { protocol: 'late-payment-cases', attempt: 1, screenshots: [], claims: [{ text: 'The court upheld the fine.', run: { step: 'ruling' } }] } };
    expect(researchProblems(ab, { protocol: analysis, attempt: aAttempt })).toContain('no claim rests on the record that names Polyglot Bureau Ltd (step decision)');
  });
});

describe('end to end', () => {
  const draftFile = (text) => {
    const f = join(tempDir('dsh-draft-'), 'draft.md');
    writeFileSync(f, text);
    return f;
  };

  test('a tutorial: run, briefed on its run, its numbers held to the run, and put on a branch with what it ran', () => {
    const { dir, env } = makeProject();
    expect(run(['research', 'protocol'], { cwd: dir, env, input: JSON.stringify(TUTORIAL) }).stderr).toBe('');
    run(['research', 'approve', 'minimum-fee-walkthrough'], { cwd: dir, env });
    expect(run(['research', 'run', 'minimum-fee-walkthrough'], { cwd: dir, env }).status).toBe(0);

    let r = run(['brief', 'write'], { cwd: dir, env, input: JSON.stringify({ ...TUTORIAL_BRIEF, research: { ...RESEARCH, claims: [{ text: 'A 300-word job comes to 45.', run: { step: 'below' } }, RESEARCH.claims[0]] } }) });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('45 is not in what step below recorded');

    r = run(['brief', 'write'], { cwd: dir, env, input: JSON.stringify(TUTORIAL_BRIEF) });
    expect(r.stderr).toBe('');

    r = run(['research', 'draft-branch', 'minimum-fee-walkthrough', '--draft', draftFile(`${PAGE}\nIt comes to 99.\n`)], { cwd: dir, env });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('the page states 99, which no claim of the brief holds');

    r = run(['research', 'draft-branch', 'minimum-fee-walkthrough', '--draft', draftFile(PAGE)], { cwd: dir, env });
    expect(r.stderr).toBe('');
    expect(r.stdout).toContain('on discovery/research-minimum-fee-walkthrough');
    const files = git(['ls-tree', '-r', '--name-only', 'discovery/research-minimum-fee-walkthrough'], dir).split('\n');
    expect(files).toEqual(expect.arrayContaining(['discovery/briefs/minimum-fee-walkthrough.md', 'discovery/drafts/minimum-fee-walkthrough.md', 'discovery/drafts/minimum-fee-walkthrough/run.json', 'discovery/research/minimum-fee-walkthrough.md']));
    const record = JSON.parse(git(['show', 'discovery/research-minimum-fee-walkthrough:discovery/drafts/minimum-fee-walkthrough/run.json'], dir));
    expect(record.steps.map((s) => s.stdout.trim())).toEqual(['total 60', 'total 40']);
    expect(git(['status', '--porcelain'], dir)).not.toContain('discovery/drafts');

    // The app changes: the tutorial is due for a rerun, and the rerun says what broke.
    const app = join(dir, 'app', 'src', 'invoice.js');
    writeFileSync(app, readFileSync(app, 'utf8').replace('Math.max(amount, client.minimumFee)', 'amount'));
    git(['add', '-A'], dir);
    git(['commit', '-q', '-m', 'Drop the minimum fee', '--date', '2026-12-18T10:00:00'], dir);
    const due = JSON.parse(run(['research'], { cwd: dir, env }).stdout).rerunDue;
    expect(due).toEqual([expect.objectContaining({ slug: 'minimum-fee-walkthrough', since: '2026-12-17' })]);
    r = run(['research', 'rerun', 'minimum-fee-walkthrough'], { cwd: dir, env });
    expect(r.status).toBe(0);
    const out = JSON.parse(r.stdout);
    expect(out).toMatchObject({ checkedAgainst: 1, attempt: 2, broke: [] });
    expect(out.changed).toEqual([{ id: 'below', was: 'total 40\n', now: 'total 30\n' }]);

    writeFileSync(app, 'export const nothing = 1;\n');
    r = run(['research', 'rerun', 'minimum-fee-walkthrough'], { cwd: dir, env });
    expect(r.status).toBe(1);
    expect(JSON.parse(r.stdout).broke.map((s) => s.id)).toEqual(['above', 'below']);
  });

  test('a brief on a run it does not name is refused', () => {
    const { dir, env } = makeProject();
    const r = run(['brief', 'write'], { cwd: dir, env, input: JSON.stringify(TUTORIAL_BRIEF) });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('there is no protocol minimum-fee-walkthrough');
  });
});
