/**
 * changes: which commits a buyer could notice, which releases have no entry yet, the
 * entry's and the article's rules, the browser's protocol (pure), then the tool in the
 * fixture: Wordbill's app gains a rush fee in v1.4.0, beside a test and a dependency
 * bump; the entry is written from the commits, the article's screenshots are taken by a
 * stand-in browser, and both go on branches without touching the checkout.
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, describe, expect, test } from 'vitest';

import { appUrlProblem, findBrowser } from '../../lib/app.mjs';
import { browserArgs, devtoolsAddress, stepScript } from '../../lib/browser.mjs';
import { checkBrief, checkPage, formatBrief, parseBrief } from '../../lib/brief.mjs';
import { addedByFile, checkEntry, fileKind, formatEntry, likelyInternal, parseEntry, pendingReleases, releaseSlug, userStrings } from '../../lib/change.mjs';
import { cleanup, FIXTURE, git, makeProject, PLUGIN_ROOT, run, tempDir } from '../../tests/helpers.mjs';
import { checkPicks, endedWeeks } from './changesLib.mjs';

/** What an article holds besides the change: enough said, outside sources, what answers the question now, what it adds, and why no page the site has can hold it. */
const SUBSTANCE = {
  ranksNow: [{ url: 'https://translatorsforum.example/t/rush-jobs', read: '2026-12-17', lacks: 'It argues about whether to charge for rush jobs and never shows an invoice that does.' }],
  claims: [
    { text: 'Wordbill adds a rush fee of 25% to jobs due within 24 hours.', fact: 'What it does' },
    { text: 'Agencies send short jobs with a deadline of the next morning.', source: { url: 'https://translatorsforum.example/t/rush-jobs', read: '2026-12-17' } },
    { text: 'Translators charge more for a job due the next day.', source: { url: 'https://translatorsforum.example/t/rush-jobs', read: '2026-12-17' } },
    { text: "The fee comes on top of the client's per-word rate.", fact: 'What it does' },
  ],
  adds: [{ text: 'A worked rush job: due tomorrow, its invoice shows the per-word total and the rush fee of 25% on a line of its own.', fact: 'What it does' }],
  unique: [{ text: 'Wordbill adds the rush fee to the invoice by itself.', fact: 'What it does' }],
  considered: [{ route: '/pricing', why: 'It gives the price of the plan; a rush job worked through is no part of it.' }],
};
const ARTICLE_PAGE = 'Since v1.4.0, Wordbill adds a rush fee of 25% to jobs due within 24 hours, and adds the rush fee to the invoice by itself. A worked rush job: due tomorrow, its invoice shows the per-word total and the rush fee on a line of its own.';

afterAll(cleanup);

describe('the pure half', () => {
  test("a file's part in a commit, and which commits no buyer could notice", () => {
    expect(fileKind('app/src/invoice.js')).toBe('code');
    expect(fileKind('app/tests/invoice.test.js')).toBe('test');
    expect(fileKind('src/invoice.spec.ts')).toBe('test');
    expect(fileKind('package-lock.json')).toBe('deps');
    expect(fileKind('app/package.json', ['    "vite": "^7.1.0"'])).toBe('deps');
    expect(fileKind('app/package.json', ['    "build": "vite build"'])).toBe('code');
    expect(fileKind('.github/workflows/test.yml')).toBe('ci');
    expect(fileKind('README.md')).toBe('docs');
    expect(fileKind('tsconfig.json')).toBe('tooling');
    const code = [{ kind: 'code' }];
    expect(likelyInternal('Add a rush fee', code)).toBe(false);
    expect(likelyInternal('refactor: split the invoice module', code)).toBe(true);
    expect(likelyInternal('Add a rush fee', [{ kind: 'test' }, { kind: 'deps' }])).toBe(true);
  });

  test('the words a commit adds that a user may read', () => {
    const lines = ["import { x } from './x.js';", "  rush: 'Rush fee (25%)',", "  const key = 'invoice-total';", '  <button>Send the invoice</button>', "  path: './src/a.js',", "  label: 'Total'"];
    expect(userStrings(lines)).toEqual(['Rush fee (25%)', 'Send the invoice', 'Total']);
    expect([...addedByFile('diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -1 +1,2 @@\n a\n+b\n+c\n')]).toEqual([['x', ['b', 'c']]]);
  });

  test('with version tags: the newest tag the first time, every tag after the newest entry later', () => {
    const tags = [{ name: 'v1.2.0', date: '2026-11-01' }, { name: 'v1.3.0', date: '2026-12-01' }, { name: 'v1.4.0', date: '2026-12-14' }];
    expect(pendingReleases({ tags, written: [], lastWeeks: [], startWeeks: 4 })).toEqual([{ name: 'v1.4.0', tag: 'v1.4.0', from: 'v1.3.0', to: 'v1.4.0', date: '2026-12-14' }]);
    expect(pendingReleases({ tags, written: ['v1.2.0'], lastWeeks: [], startWeeks: 4 }).map((r) => [r.name, r.from])).toEqual([['v1.3.0', 'v1.2.0'], ['v1.4.0', 'v1.3.0']]);
    expect(pendingReleases({ tags, written: ['v1.4.0'], lastWeeks: [], startWeeks: 4 })).toEqual([]);
    expect(pendingReleases({ tags: [tags[0]], written: [], lastWeeks: [], startWeeks: 4 })[0].from).toBeNull();
  });

  test('without tags: the last weeks as one the first time, each ended week after the newest entry later', () => {
    const first = endedWeeks('2026-W51', [], 4);
    expect(first.map((w) => w.week)).toEqual(['2026-W47', '2026-W48', '2026-W49', '2026-W50']);
    expect(pendingReleases({ tags: [], written: [], lastWeeks: first, startWeeks: 4 })).toEqual([{ name: '2026-W50', tag: null, since: '2026-11-16', until: '2026-12-13', date: '2026-12-13' }]);
    const later = endedWeeks('2027-W01', ['2026-W50'], 4);
    expect(later.map((w) => w.week)).toEqual(['2026-W51', '2026-W52', '2026-W53']);
    expect(pendingReleases({ tags: [], written: ['2026-W50'], lastWeeks: later, startWeeks: 4 }).map((r) => r.name)).toEqual(['2026-W51', '2026-W52', '2026-W53']);
    expect(endedWeeks('2026-W51', ['2026-W50'], 4)).toEqual([]);
    expect(releaseSlug('v1.4.0')).toBe('v1-4-0');
    expect(releaseSlug('2026-W50')).toBe('2026-w50');
  });

  const release = { name: 'v1.4.0', tag: 'v1.4.0', from: 'v1.3.0', to: 'v1.4.0', date: '2026-12-14' };
  const commits = new Map([
    ['a'.repeat(40), { sha: 'a'.repeat(40), short: 'aaaaaaa', date: '2026-12-10', subject: 'Add a rush fee', body: '', added: ['const RUSH = 0.25; // 25% on jobs due within 24 hours'], internal: false }],
    ['b'.repeat(40), { sha: 'b'.repeat(40), short: 'bbbbbbb', date: '2026-12-11', subject: 'test: cover the rush fee', body: '', added: [], internal: true }],
  ]);
  const factSections = { 'What it does': '- Applies each client\'s per-word rate and minimum fee.' };

  test("an entry's rules: each change on the release's commits, its numbers in them, no internal commit, no ranking", () => {
    const ok = { release: 'v1.4.0', changes: [{ text: 'Jobs due within 24 hours take a rush fee of 25%.', commits: ['aaaaaaa'], fact: 'What it does' }] };
    expect(checkEntry(ok, { release, commits, factSections, maxChanges: 8 })).toEqual([]);
    const bad = {
      release: 'v1.4.0',
      changes: [
        { text: 'The best rush fee: 30% on jobs due within 24 hours.', commits: ['aaaaaaa'] },
        { text: 'Tests cover the rush fee.', commits: ['bbbbbbb'] },
        { text: 'Faster invoices.', commits: ['ccccccc'] },
        { text: 'Something.', commits: [] },
      ],
    };
    expect(checkEntry(bad, { release, commits, factSections, maxChanges: 3, writtenReleases: ['v1.4.0'] })).toEqual([
      'v1.4.0 has an entry already',
      '4 changes, more than an entry takes (3): keep those a buyer notices most',
      'change "The best rush fee: 30% on jobs due within 24 hours…": 30 is in none of its commits',
      'change "The best rush fee: 30% on jobs due within 24 hours…": "best" ranks the product, which a changelog does not',
      'change "Tests cover the rush fee.": bbbbbbb ("test: cover the rush fee") changes no code a buyer uses (tests, dependencies, tooling or docs only)',
      'change "Faster invoices.": ccccccc is not a commit of v1.4.0',
      'change "Something.": it names no commit of the release',
    ]);
    expect(checkEntry(ok, { release: null, commits, factSections, maxChanges: 8 })[0]).toMatch(/there is no release "v1.4.0" without an entry/);
  });

  test('an entry written and read back', () => {
    const text = formatEntry({ release: 'v1.4.0', changes: [{ text: 'Jobs due within 24 hours take a rush fee of 25%.', commits: ['a'.repeat(40)], fact: 'What it does' }] }, { product: 'Wordbill', release, commits, written: '2026-12-17', language: 'en' });
    expect(text).toContain('- Jobs due within 24 hours take a rush fee of 25%. [change: aaaaaaa, 2026-12-10] [fact: What it does]');
    expect(parseEntry(text)).toEqual({
      title: 'Wordbill v1.4.0',
      written: '2026-12-17',
      release: 'v1.4.0',
      released: '2026-12-14',
      commits: 'v1.3.0..v1.4.0',
      changes: [{ text: 'Jobs due within 24 hours take a rush fee of 25%.', commits: [{ commit: 'aaaaaaa', date: '2026-12-10' }], fact: 'What it does' }],
    });
  });

  test("the picks: notable commits of the release, at most an entry's worth, an article only for a buyer question, within the ceiling", () => {
    const releases = [{ name: 'v1.4.0', commits: [...commits.values()] }];
    expect(checkPicks([{ release: 'v1.4.0', notable: ['aaaaaaa'], article: 'aaaaaaa', question: 'q03' }], { releases, maxChanges: 8, articlesLeft: 1, questionIds: ['q03'] })).toEqual([]);
    expect(checkPicks([{ release: 'v1.4.0', notable: ['aaaaaaa'], article: null }], { releases, maxChanges: 8, articlesLeft: 0 })).toEqual([]);
    expect(checkPicks([{ release: 'v1.4.0', notable: ['bbbbbbb'], article: 'aaaaaaa' }, { release: 'v9' }], { releases, maxChanges: 8, articlesLeft: 0, questionIds: ['q03'] })).toEqual([
      'v1.4.0: bbbbbbb ("test: cover the rush fee") changes no code a buyer uses',
      "v1.4.0: the article's commit aaaaaaa is not one of its notable changes",
      'v1.4.0: an article answers a buyer question of the set ("question"); a change that answers none goes in the changelog alone',
      "v9 is not a release this week's evidence lists",
      '1 article(s) picked, and the ceiling leaves room for 0',
    ]);
    expect(checkPicks([{ release: 'v1.4.0', notable: ['aaaaaaa'], article: 'aaaaaaa', question: 'q99' }], { releases, maxChanges: 8, articlesLeft: 1, questionIds: ['q03'] })).toEqual(['v1.4.0: q99 is not a question of the set']);
  });

  const article = {
    // what every page holds: enough said, outside sources, what answers it now, what it adds, why no page the site has
    question: 'How do I bill a rush job as a freelance translator?',
    questionId: 'q03',
    buyer: 'The freelance translator',
    route: '/blog/rush-fee',
    ...SUBSTANCE,
    change: {
      release: 'v1.4.0',
      claims: [{ text: 'Since v1.4.0, a job due within 24 hours takes a rush fee of 25%.', change: { commit: 'aaaaaaa', date: '2026-12-10' } }],
      screenshots: [{ name: 'invoice-rush.png', shows: 'An invoice with its rush fee line', path: '/invoices/demo', commit: 'aaaaaaa', steps: [{ click: '#rush' }, { type: '#due', text: 'tomorrow' }, { wait: 200 }, { waitFor: '.rush-line' }] }],
    },
  };
  const articleFacts = { 'What it does': "- Applies each client's per-word rate and minimum fee.\n- Adds a rush fee of 25% to jobs due within 24 hours." };

  test("an article's brief: written and read back, its claims on commits, its screenshots of what they change", () => {
    const b = parseBrief(formatBrief({ ...article, language: 'en' }, { product: 'Wordbill', written: '2026-12-17' }));
    expect(b.change).toEqual(article.change);
    const rules = { factSections: articleFacts, product: 'Wordbill', articlesRoute: '/blog', minClaims: 5, minSourced: 2, maxScreenshots: 6 };
    expect(checkBrief(b, { ...rules, commits })).toEqual([]);
    const v14 = '1.4.0';
    expect(checkBrief(b, { ...rules, commits: null })[0]).toMatch(/no app source to read it from/);
    expect(checkBrief({ ...b, questionId: null, change: { ...b.change, screenshots: [] } }, { ...rules, commits })).toEqual([
      'an article about an app change answers a buyer question of the set (questionId): without one, the change goes in the changelog alone',
      'an article about an app change shows the change at work in at least one screenshot of the real app',
    ]);
    const wrong = { ...b, unique: [{ text: 'Rush fees.', change: { commit: 'aaaaaaa', date: '2026-12-10' } }], change: { ...b.change, claims: [{ text: `In ${v14} the fee is 40%.`, change: { commit: 'aaaaaaa', date: '2026-12-09' } }], screenshots: [{ name: 'Shot.PNG', shows: 'x', path: 'invoices', commit: 'bbbbbbb', steps: [{ unknown: 'scroll' }] }] } };
    expect(checkBrief(wrong, { ...rules, commits, articlesInWindow: 1, maxArticles: 1, windowWeeks: 4 })).toEqual([
      'only "Rush fees.": what only this product can say rests on its facts, not on a commit: write the change into the product record first',
      'change "In 1.4.0 the fee is 40%.": aaaaaaa is dated 2026-12-10, not 2026-12-09',
      'change "In 1.4.0 the fee is 40%.": 40 is not in aaaaaaa',
      'screenshot Shot.PNG: a name such as rush-fee.png (small letters, digits and dashes)',
      'screenshot Shot.PNG: its path "invoices" is not a path of the app such as /invoices/new',
      'screenshot Shot.PNG: it shows bbbbbbb, which none of the claims rests on',
      'screenshot Shot.PNG: a step is click <selector>, type <selector> = <text>, wait <milliseconds> or wait for <selector>',
      '1 article(s) about an app change were briefed in the last 4 week(s), the ceiling (1)',
    ]);
  });

  test("an article's page shows only its screenshots, and states only its claims' numbers", () => {
    const b = parseBrief(formatBrief({ ...article, language: 'en' }, { product: 'Wordbill', written: '2026-12-17' }));
    expect(checkPage(`${ARTICLE_PAGE}\n\n![The invoice](rush-fee/invoice-rush.png)\n`, b)).toEqual([]);
    expect(checkPage(`${ARTICLE_PAGE}\n\n![A mockup](mockup-2.png)\n`, b)).toEqual(['the page shows the image mockup-2.png, which is none of the brief\'s screenshots: every image is a screenshot of the real app the brief names']);
  });

  test('the address screenshots come from is never production', () => {
    const domains = ['wordbill.example', 'app.wordbill.example'];
    expect(appUrlProblem('http://localhost:5173', domains)).toBeNull();
    expect(appUrlProblem('http://wordbill.test', domains)).toBeNull();
    expect(appUrlProblem('http://192.168.1.20:3000', domains)).toBeNull();
    expect(appUrlProblem('https://staging.wordbill.example', domains)).toBeNull();
    expect(appUrlProblem('https://app-preview.wordbill.example', domains)).toBeNull();
    expect(appUrlProblem('https://app.wordbill.example', domains)).toMatch(/never from production/);
    expect(appUrlProblem('https://wordbill.example', domains)).toMatch(/never from production/);
    expect(appUrlProblem('ftp://x.example', domains)).toMatch(/not an http/);
  });

  test('the browser: found where it is installed, started headless in its own profile, driven by small scripts', () => {
    const at = (paths) => (p) => paths.includes(p);
    expect(findBrowser({ PATH: '/usr/bin' }, 'darwin', at(['/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge']))).toEqual({ name: 'Microsoft Edge', path: '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge' });
    expect(findBrowser({ PATH: '/usr/local/bin:/usr/bin' }, 'linux', at(['/usr/bin/chromium']))).toEqual({ name: 'Chromium', path: '/usr/bin/chromium' });
    expect(findBrowser({ PATH: '/usr/bin', DISCOVERY_HARNESS_BROWSER: '/opt/b' }, 'linux', at(['/opt/b'])).path).toBe('/opt/b');
    expect(findBrowser({ PATH: '/usr/bin' }, 'linux', at([]))).toBeNull();
    expect(browserArgs('/tmp/p', { width: 1280, height: 800 })).toEqual(expect.arrayContaining(['--headless=new', '--user-data-dir=/tmp/p', '--window-size=1280,800', '--disable-extensions']));
    expect(devtoolsAddress('x\nDevTools listening on ws://127.0.0.1:9/devtools/browser/a\n')).toBe('ws://127.0.0.1:9/devtools/browser/a');
    expect(stepScript({ click: '#rush' })).toContain('document.querySelector("#rush")');
    expect(stepScript({ type: '#due', text: 'tomorrow' })).toContain('"tomorrow"');
  });
});

/** A commit in the fixture's repository on a given day. */
function commitOn(dir, date, message) {
  git(['add', '-A'], dir);
  execGit(dir, ['commit', '-q', '-m', message], date);
  return git(['rev-parse', '--short', 'HEAD'], dir);
}

function execGit(dir, args, date) {
  const stamp = `${date}T12:00:00`;
  execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: dir, env: { ...process.env, GIT_AUTHOR_DATE: stamp, GIT_COMMITTER_DATE: stamp }, stdio: 'ignore' });
}

describe('in the fixture', () => {
  const setup = () => {
    const p = makeProject();
    const { dir } = p;
    execGit(dir, ['tag', '-a', 'v1.3.0', '-m', 'v1.3.0'], '2026-12-08');
    const src = join(dir, 'app', 'src', 'invoice.js');
    writeFileSync(src, `${readFileSync(src, 'utf8').replace('  return Math.max(amount, client.minimumFee);', '  const rush = job.dueWithinHours <= 24 ? amount * RUSH_RATE : 0;\n  return Math.max(amount, client.minimumFee) + rush;')}\n// A rush fee of 25% on jobs due within 24 hours.\nexport const RUSH_RATE = 0.25;\nLABELS.rush = 'Rush fee (25%)';\n`);
    const rush = commitOn(dir, '2026-12-10', 'Add a rush fee for jobs due within 24 hours\n\nInvoices for jobs due within 24 hours add 25% to the total.');
    const testDir = join(dir, 'app', 'tests');
    mkdirSync(testDir, { recursive: true });
    writeFileSync(join(testDir, 'invoice.test.js'), "test('a rush job adds 30 percent', () => {});\n");
    const testCommit = commitOn(dir, '2026-12-11', 'test: cover the rush fee');
    const pkg = join(dir, 'app', 'package.json');
    writeFileSync(pkg, readFileSync(pkg, 'utf8').replace('"vite": "^7.0.0"', '"vite": "^7.1.0"'));
    const bump = commitOn(dir, '2026-12-12', 'Bump vite');
    appendFileSync(join(dir, 'site', 'src', 'pages', 'pricing.astro'), '\n<!-- a site change -->\n');
    const site = commitOn(dir, '2026-12-13', 'Say more about prices on the site');
    execGit(dir, ['tag', '-a', 'v1.4.0', '-m', 'v1.4.0'], '2026-12-14');
    return { ...p, rush, testCommit, bump, site };
  };

  test('the evidence: the newest release only, its app commits, which of them a buyer could notice', () => {
    const { dir, env, ctx, rush, testCommit, bump, site } = setup();
    const r = run(['changes'], { cwd: dir, env });
    expect(r.stderr).toBe('');
    const out = JSON.parse(r.stdout);
    expect(out.app).toBe('app');
    expect(out.releases.map((x) => [x.name, x.from])).toEqual([['v1.4.0', 'v1.3.0']]);
    const commits = out.releases[0].commits;
    expect(commits.map((c) => c.short)).toEqual([bump, testCommit, rush]);
    expect(commits.map((c) => c.short)).not.toContain(site);
    expect(commits.map((c) => c.internal)).toEqual([true, true, false]);
    expect(commits[2]).toMatchObject({ date: '2026-12-10', subject: 'Add a rush fee for jobs due within 24 hours', strings: ['Rush fee (25%)'], files: [{ path: 'app/src/invoice.js', kind: 'code', added: 6, removed: 1 }] });
    expect(commits[2].diff).toContain('+export const RUSH_RATE = 0.25;');
    expect(commits[0].files[0].kind).toBe('deps');
    expect(out.cap).toMatchObject({ maxChangesPerEntry: 8, articles: 1, weeks: 4, articlesLeft: 1 });
    expect(out.cap.note).toMatch(/never targets/);
    expect(existsSync(join(ctx.historyDir, '2026-W51', 'changes.json'))).toBe(true);
    expect(JSON.parse(run(['history', '--json'], { cwd: dir, env }).stdout).changesDue).toBe(false);
    expect(run(['report'], { cwd: dir, env }).status).toBe(0);
    const report = readFileSync(join(ctx.historyDir, '2026-W51', 'report.md'), 'utf8');
    expect(report).toContain("- The app's release v1.4.0 has no changelog entry yet (1 change a buyer may notice). The weekly run you type writes it.");
    expect(report).toContain('## App changes');
    expect(report).toContain('| v1.4.0 | 2026-12-14 | 3 | 1 |');
  });

  test('the picks, the entry written from the commits, and its branch', () => {
    const { dir, env, rush, testCommit } = setup();
    run(['changes'], { cwd: dir, env });
    const bad = run(['changes', 'save'], { cwd: dir, env, input: JSON.stringify([{ release: 'v1.4.0', notable: [testCommit], article: null }]) });
    expect(bad.status).toBe(1);
    expect(bad.stderr).toMatch(/changes no code a buyer uses/);
    expect(run(['changes', 'save'], { cwd: dir, env, input: JSON.stringify([{ release: 'v1.4.0', notable: [rush], article: rush }]) }).stderr).toMatch(/an article answers a buyer question of the set/);
    expect(run(['changes', 'save'], { cwd: dir, env, input: JSON.stringify([{ release: 'v1.4.0', notable: [rush], article: rush, question: 'q03' }]) }).status).toBe(0);

    const refused = run(['changes', 'write'], { cwd: dir, env, input: JSON.stringify({ release: 'v1.4.0', changes: [{ text: 'A rush job adds 30%.', commits: [rush] }, { text: 'Tests.', commits: [testCommit] }] }) });
    expect(refused.status).toBe(1);
    expect(refused.stderr).toMatch(/30 is in none of its commits/);
    expect(refused.stderr).toMatch(/changes no code a buyer uses/);
    const w = run(['changes', 'write'], { cwd: dir, env, input: JSON.stringify({ release: 'v1.4.0', changes: [{ text: 'Jobs due within 24 hours take a rush fee of 25%.', commits: [rush] }] }) });
    expect(w.stderr).toBe('');
    expect(w.stdout).toMatch(/wrote the changelog entry for v1.4.0 \(discovery\/changelog\/v1-4-0.md\)/);
    const entry = readFileSync(join(dir, 'discovery', 'changelog', 'v1-4-0.md'), 'utf8');
    expect(entry).toContain(`- Jobs due within 24 hours take a rush fee of 25%. [change: ${rush}, 2026-12-10]`);
    expect(entry).toContain('- Commits: v1.3.0..v1.4.0');
    expect(JSON.parse(run(['changes'], { cwd: dir, env }).stdout).releases).toEqual([]);

    const before = git(['status', '--porcelain'], dir);
    const b = run(['changes', 'draft-branch', 'v1-4-0'], { cwd: dir, env });
    expect(b.stdout).toMatch(/put 1 file\(s\) on discovery\/change-v1-4-0-2026-12-17/);
    expect(git(['show', 'discovery/change-v1-4-0-2026-12-17:discovery/changelog/v1-4-0.md'], dir)).toBe(entry.trimEnd());
    expect(git(['status', '--porcelain'], dir)).toBe(before);
    expect(JSON.parse(run(['changes', 'list', '--json'], { cwd: dir, env }).stdout).entries).toEqual([{ slug: 'v1-4-0', release: 'v1.4.0', released: '2026-12-14', written: '2026-12-17', changes: 1 }]);
  });

  test('an article: its brief on the commit, screenshots from the running app in a fresh profile, never production, and its branch', () => {
    const { dir, env, ctx, rush } = setup();
    const record = join(dir, 'discovery', 'product.md');
    writeFileSync(record, readFileSync(record, 'utf8').replace('- Costs $12 a month', '- Adds a rush fee of 25% to jobs due within 24 hours.\n- Costs $12 a month'));
    const brief = {
      question: 'How do I bill a rush job as a freelance translator?',
      questionId: 'q03',
      buyer: 'The freelance translator',
      route: '/blog/rush-fee',
      ...SUBSTANCE,
      change: {
        release: 'v1.4.0',
        claims: [{ text: 'Since v1.4.0, a job due within 24 hours takes a rush fee of 25%.', change: { commit: rush, date: '2026-12-10' } }],
        screenshots: [{ name: 'invoice-rush.png', shows: 'An invoice with its rush fee line', path: '/invoices/demo', commit: rush, steps: [{ click: '#rush' }, { waitFor: '.rush-line' }] }],
      },
      title: 'Bill a rush job',
      description: 'A rush fee on short deadlines.',
    };
    const dated = run(['brief', 'write'], { cwd: dir, env, input: JSON.stringify({ ...brief, change: { ...brief.change, claims: [{ ...brief.change.claims[0], change: { commit: rush, date: '2026-12-11' } }] } }) });
    expect(dated.stderr).toMatch(/is dated 2026-12-10, not 2026-12-11/);
    expect(run(['brief', 'write'], { cwd: dir, env, input: JSON.stringify(brief) }).status).toBe(0);
    const second = run(['brief', 'write'], { cwd: dir, env, input: JSON.stringify({ ...brief, route: '/blog/rush-fee-2' }) });
    expect(second.stderr).toMatch(/1 article\(s\) about an app change were briefed in the last 4 week\(s\), the ceiling \(1\)/);
    expect(run(['brief-check', 'rush-fee'], { cwd: dir, env }).status).toBe(0);

    const draft = join(tempDir(), 'draft.md');
    writeFileSync(draft, `# Bill a rush job\n\n${ARTICLE_PAGE}\n\n![The invoice with its rush fee](rush-fee/invoice-rush.png)\n`);
    const notYet = run(['changes', 'draft-branch', 'rush-fee', '--draft', draft], { cwd: dir, env });
    expect(notYet.stderr).toMatch(/invoice-rush.png is not taken yet/);

    const log = join(tempDir(), 'browser.log');
    const benv = { ...env, DISCOVERY_HARNESS_BROWSER: join(PLUGIN_ROOT, 'tests', 'fixtures', 'fake-browser.mjs'), FAKE_BROWSER_LOG: log };
    const missing = run(['changes', 'shoot', 'rush-fee'], { cwd: dir, env: { ...benv, FAKE_BROWSER_MISSING: '#rush' } });
    expect(missing.stderr).toMatch(/invoice-rush.png: the page at http:\/\/localhost:5173\/invoices\/demo has no element "#rush"/);
    writeFileSync(log, '');
    const shot = run(['changes', 'shoot', 'rush-fee'], { cwd: dir, env: benv });
    expect(shot.stderr).toBe('');
    expect(shot.stdout).toMatch(/took invoice-rush.png of http:\/\/localhost:5173\/invoices\/demo/);
    const calls = readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    expect(calls[0].profileEmpty).toBe(true);
    expect(calls[0].args).toEqual(expect.arrayContaining(['--headless=new', '--disable-extensions']));
    expect(calls.find((c) => c.method === 'Emulation.setDeviceMetricsOverride').params).toEqual({ width: 1280, height: 800, deviceScaleFactor: 2, mobile: false });
    expect(calls.find((c) => c.method === 'Page.navigate').params.url).toBe('http://localhost:5173/invoices/demo');
    expect(calls.filter((c) => c.method === 'Runtime.evaluate').map((c) => c.params.expression)).toEqual([expect.stringContaining('"#rush"'), expect.stringContaining('".rush-line"')]);
    const meta = JSON.parse(readFileSync(join(ctx.stateDir, 'screenshots', 'rush-fee', 'invoice-rush.json'), 'utf8'));
    expect(meta).toMatchObject({ url: 'http://localhost:5173/invoices/demo', commit: rush, takenAt: '2026-12-17', browser: 'the browser DISCOVERY_HARNESS_BROWSER names' });

    const other = join(tempDir(), 'other.md');
    writeFileSync(other, `# Bill a rush job\n\n${ARTICLE_PAGE}\n\n![A mockup](mockup.png)\n`);
    expect(run(['changes', 'draft-branch', 'rush-fee', '--draft', other], { cwd: dir, env }).stderr).toMatch(/shows the image mockup.png, which is none of the brief's screenshots/);
    const before = git(['status', '--porcelain'], dir);
    const ok = run(['changes', 'draft-branch', 'rush-fee', '--draft', draft], { cwd: dir, env });
    expect(ok.stderr).toBe('');
    const branch = 'discovery/change-rush-fee-2026-12-17';
    expect(git(['ls-tree', '-r', '--name-only', branch, 'discovery/drafts', 'discovery/briefs'], dir).split('\n')).toEqual(['discovery/briefs/rush-fee.md', 'discovery/drafts/rush-fee.md', 'discovery/drafts/rush-fee/invoice-rush.png']);
    expect(git(['status', '--porcelain'], dir)).toBe(before);
    expect(JSON.parse(run(['changes', 'list', '--json'], { cwd: dir, env }).stdout).articles).toEqual([{ slug: 'rush-fee', route: '/blog/rush-fee', release: 'v1.4.0', written: '2026-12-17', screenshots: [{ name: 'invoice-rush.png', taken: '2026-12-17' }] }]);

    const settings = join(dir, 'discovery-harness.json');
    writeFileSync(settings, readFileSync(settings, 'utf8').replace('http://localhost:5173', 'https://app.wordbill.example'));
    expect(run(['changes', 'shoot', 'rush-fee'], { cwd: dir, env: benv }).stderr).toMatch(/never from production/);
  });

  test("a checkout without the change takes no screenshot of it, and nothing runs without the app's source", () => {
    const { dir, env, rush } = setup();
    const record = join(dir, 'discovery', 'product.md');
    writeFileSync(record, readFileSync(record, 'utf8').replace('- Costs $12 a month', '- Adds a rush fee of 25% to jobs due within 24 hours.\n- Costs $12 a month'));
    const brief = JSON.parse(readFileSync(join(FIXTURE, 'brief.json'), 'utf8'));
    run(['brief', 'write'], { cwd: dir, env, input: JSON.stringify({ ...brief, route: '/blog/rush', change: { release: 'v1.4.0', claims: [{ text: 'A rush fee of 25% for jobs due within 24 hours.', change: { commit: rush, date: '2026-12-10' } }], screenshots: [{ name: 'rush.png', shows: 'The rush fee', path: '/', commit: rush, steps: [] }] } }) });
    git(['checkout', '-q', 'v1.3.0'], dir);
    const r = run(['changes', 'shoot', 'rush'], { cwd: dir, env: { ...env, DISCOVERY_HARNESS_BROWSER: join(PLUGIN_ROOT, 'tests', 'fixtures', 'fake-browser.mjs') } });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/does not hold the change yet/);
    git(['checkout', '-q', 'main'], dir);
    const settings = join(dir, 'discovery-harness.json');
    writeFileSync(settings, readFileSync(settings, 'utf8').replace('"appRoot": "app"', '"appRoot": null'));
    expect(run(['changes'], { cwd: dir, env }).stderr).toMatch(/the settings name no app source/);
  });
});
