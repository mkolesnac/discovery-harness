/**
 * brief: the form written and read back and its rules (pure): every claim on its
 * basis, substance enough for a page of its own, a flat site, no new page where a page
 * the site has could hold the answer, the ceiling; then write, the ceiling, list, and
 * a draft put on a branch without touching the checkout.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, describe, expect, test } from 'vitest';

import { checkBrief, checkPage, formatBrief, inArticles, parseBrief, says, slugOf } from '../../lib/brief.mjs';
import { DRAFT, FIXTURE, cleanup, git, makeProject, run } from '../../tests/helpers.mjs';

afterAll(cleanup);

const BRIEF = JSON.parse(readFileSync(join(FIXTURE, 'brief.json'), 'utf8'));
const FACTS = { 'In one paragraph': 'Wordbill counts words.', 'What it does': '- Applies each client\'s per-word rate and minimum fee.\n- Plans: $12 a month.', 'What it never does': '- It does not translate anything.' };

describe('the form', () => {
  test('written and read back', () => {
    const b = parseBrief(formatBrief({ ...BRIEF, language: 'en' }, { product: 'Wordbill', written: '2026-12-17' }));
    expect(b).toMatchObject({ question: BRIEF.question, questionId: 'q02', route: '/blog/per-word-minimum-fee', written: '2026-12-17', language: 'en', buyer: 'The freelance translator' });
    expect(b.claims).toEqual(BRIEF.claims);
    expect(b.adds).toEqual(BRIEF.adds);
    expect(b.ranksNow).toEqual(BRIEF.ranksNow);
    expect(b.considered).toEqual(BRIEF.considered);
    expect(b.alsoAnswers).toEqual([]);
    expect(b.unique).toEqual(BRIEF.unique);
    expect(b.mustNot).toEqual(BRIEF.mustNot);
    expect(b.links).toEqual(BRIEF.links);
    expect(b.searches).toEqual([{ query: 'how to invoice a translation agency', impressions: 137 }]);
  });

  test('the other questions it answers', () => {
    const b = parseBrief(formatBrief({ ...BRIEF, alsoAnswers: ['q04', 'q05'], language: 'en' }, { product: 'Wordbill', written: '2026-12-17' }));
    expect(b.alsoAnswers).toEqual(['q04', 'q05']);
  });

  test("the author and dates, and the author's own note, written and read back", () => {
    const author = { name: 'Mara Lind', role: 'founder of Wordbill', bio: 'Mara translated from German for twelve years.', links: ['https://mara-lind.example'], page: '/about' };
    const note = 'The first agency that paid me a minimum fee asked why the invoice still showed 140 words.\nNow every invoice I send shows both.';
    const text = formatBrief({ ...BRIEF, language: 'en', authorNote: note }, { product: 'Wordbill', written: '2026-12-17', author });
    expect(text).toContain('- Structured data: an Article (schema.org)');
    const b = parseBrief(text);
    expect(b.author).toEqual(author);
    expect(b.authorNote).toBe(note);
    expect(b.links).toEqual(BRIEF.links);
    const none = parseBrief(formatBrief({ ...BRIEF, language: 'en' }, { product: 'Wordbill', written: '2026-12-17', author: { ...author, page: null, links: [] } }));
    expect(none.author).toMatchObject({ page: null, links: [] });
    expect(none.authorNote).toBeNull();
    expect(formatBrief({ ...BRIEF, language: 'en' }, { product: 'Wordbill', written: '2026-12-17', author: { ...author, page: null } })).toMatch(/- Author page: none yet\. Whoever builds the site makes one/);
  });

  test('a slug from the route, else the question', () => {
    expect(slugOf('/blog/Per-Word Fee/')).toBe('per-word-fee');
    expect(slugOf('', 'Jak fakturovat za slovo?')).toBe('jak-fakturovat-za-slovo');
  });
});

describe('the rules', () => {
  const ctx = { factSections: FACTS, product: 'Wordbill', articlesRoute: '/blog', minClaims: 5, minSourced: 2 };

  test('the fixture brief keeps them', () => {
    expect(checkBrief(BRIEF, ctx)).toEqual([]);
  });

  test('no basis, an unknown fact, a number not in its fact, an undated source, nothing unique', () => {
    const bad = {
      ...BRIEF,
      claims: [{ text: 'It saves 3 hours a month.', fact: 'What it does' }, { text: 'Rated 4.8 out of 5.', fact: 'What it does' }, { text: 'Agencies pay late.', source: { url: 'https://x.example/', read: null } }, { text: 'Floating.' }, { text: 'x', fact: 'Prices' }, BRIEF.claims[1]],
      unique: [],
    };
    expect(checkBrief(bad, ctx)).toEqual([
      '"What only Wordbill can say" is empty: without something only this product can say, there is no page',
      'claim "It saves 3 hours a month.": 3 is not in the record\'s "What it does"',
      'claim "Rated 4.8 out of 5.": 4.8 is not in the record\'s "What it does"',
      'claim "Rated 4.8 out of 5.": 5 is not in the record\'s "What it does"',
      'claim "Rated 4.8 out of 5.": a rating or a quote needs an outside source, not a fact',
      'claim "Agencies pay late.": the source has no date it was read',
      'claim "Floating.": it rests on neither a fact nor a source',
      'claim "x": the product record has no section "Prices"',
    ]);
  });

  test('a number in its fact passes', () => {
    expect(checkBrief({ ...BRIEF, claims: [...BRIEF.claims, { text: 'It costs $12 a month.', fact: 'What it does' }] }, ctx)).toEqual([]);
  });

  test('a thin page is refused: too few claims, too few outside sources, nothing that answers it now, nothing added', () => {
    const thin = { ...BRIEF, claims: BRIEF.claims.slice(0, 2), ranksNow: [], adds: [] };
    expect(checkBrief(thin, ctx)).toEqual([
      'the page says 2 thing(s); a page of its own says 5 at least, or it is a paragraph for a page the site has',
      '1 claim(s) rest on an outside source; a page holds 2 at least, so it says more about the reader\'s problem than about Wordbill',
      '"What answers it now" is empty: read the pages the assistants cite and Google shows for the question, and say what each lacks',
      '"What a reader gets here and not there" is empty: a page that adds nothing to what answers the question now is filler',
    ]);
    const vague = { ...BRIEF, ranksNow: [{ url: 'forum', read: 'today', lacks: ' ' }], adds: [{ text: 'It saves 3 hours.', fact: 'What it does' }] };
    expect(checkBrief(vague, ctx)).toEqual([
      'what it adds "It saves 3 hours.": 3 is not in the record\'s "What it does"',
      '"What answers it now": forum has no address',
      '"What answers it now": forum has no date it was read',
      '"What answers it now": forum does not say what it lacks',
    ]);
  });

  test('a new page sits directly in the articles folder', () => {
    expect(inArticles('/blog/minimum-fees', '/blog')).toBe(true);
    expect(inArticles('/blog/fees/minimum', '/blog')).toBe(false);
    expect(inArticles('/guides/minimum-fees', '/blog')).toBe(false);
    expect(inArticles('/blog/', '/blog')).toBe(false);
    expect(inArticles('/minimum-fees', '/')).toBe(true);
    expect(checkBrief({ ...BRIEF, route: '/blog/fees/per-word' }, ctx)).toEqual(['the route /blog/fees/per-word is not directly in the articles folder: a new page goes at /blog/<slug>, one level, nothing deeper']);
    expect(checkBrief(BRIEF, { ...ctx, articlesRoute: null })).toEqual(['the site has no articles folder set (articlesRoute): setup settles it']);
    // A refresh keeps the page where it is.
    expect(checkBrief({ ...BRIEF, route: '/features/word-counts' }, { ...ctx, newPage: false })).toEqual([]);
  });

  test('no new page where a page the site has could hold the answer', () => {
    const sitePages = ['/', '/pricing', '/blog/invoice-per-word'];
    expect(checkBrief(BRIEF, { ...ctx, sitePages })).toEqual([]);
    expect(checkBrief({ ...BRIEF, route: '/blog/invoice-per-word' }, { ...ctx, sitePages })).toEqual(['/blog/invoice-per-word is a page the site has already: update it (a tuning brief, kind update) rather than brief it again']);
    expect(checkBrief({ ...BRIEF, considered: [] }, { ...ctx, sitePages })).toEqual(['"Why not a page the site has" is empty: name the pages of the site closest to the question and why none can hold the answer']);
    expect(checkBrief({ ...BRIEF, considered: [{ route: '/blog/gone', why: '' }] }, { ...ctx, sitePages })).toEqual(['"Why not a page the site has": /blog/gone is not a page of the site', '"Why not a page the site has": /blog/gone says not why']);
    // A site with its homepage alone has no page to consider.
    expect(checkBrief({ ...BRIEF, considered: [] }, { ...ctx, sitePages: ['/'] })).toEqual([]);
  });

  test('the ceiling, and a page added before that moved nothing, hold a new page back; a refresh is no new page', () => {
    expect(checkBrief(BRIEF, { ...ctx, pagesInWindow: 2, maxNewPages: 2, windowWeeks: 4 })).toEqual(['2 new page(s) were briefed in the last 4 week(s), the ceiling (2); the ceiling is the most, never a target']);
    const held = [{ route: '/blog/minimum-fees', why: 'In the sitemap since 2026-W40 and shown in Google not once over the 8 weeks to Dec 13.' }];
    expect(checkBrief(BRIEF, { ...ctx, held })).toEqual(['/blog/minimum-fees has moved nothing: In the sitemap since 2026-W40 and shown in Google not once over the 8 weeks to Dec 13. Rework or retire it before the site takes another new page']);
    expect(checkBrief(BRIEF, { ...ctx, newPage: false, pagesInWindow: 2, maxNewPages: 2, held })).toEqual([]);
  });

  test('the questions it answers are of the set', () => {
    expect(checkBrief({ ...BRIEF, alsoAnswers: ['q09'] }, { ...ctx, questionIds: ['q02', 'q04'] })).toEqual(['q09 is not a question of the set']);
  });

  test('a page says no more than its brief, and says what it exists for', () => {
    expect(checkPage(DRAFT, BRIEF)).toEqual([]);
    expect(checkPage(`${DRAFT}\nMost agencies pay in 30 days. "Wordbill changed my life," says Jana. ★★★★★`, BRIEF)).toEqual([
      'the page states 30, which no claim of the brief holds',
      'the page quotes "Wordbill changed my life,", which no claim of the brief holds',
      'the page states a rating no claim of the brief holds',
    ]);
    expect(checkPage('# How\n\nMultiply the words by the rate.', BRIEF)).toEqual([
      'the page leaves out what only the product can say: "Wordbill applies each client\'s per-word rate and minimum fee…": it is why the page exists',
      'the page leaves out what the page adds: "A worked job: the words times the rate come to less than the…": it is why the page exists',
    ]);
  });

  test("a real author, and a note in the author's own words", () => {
    expect(checkBrief(BRIEF, { ...ctx, author: null })).toEqual(["nobody is named as the page's author (the author setting): the owner gives a real person's name, role and bio once, and the plugin never makes one up"]);
    expect(checkBrief({ ...BRIEF, authorNote: 'I bill every agency the same way.' }, { ...ctx, author: { name: 'Mara Lind' }, maxNoteChars: 1200 })).toEqual([]);
    expect(checkBrief({ ...BRIEF, authorNote: '## Me\nIt saves time. [fact: What it does]' }, { ...ctx, maxNoteChars: 20 })).toEqual([
      "the author's note is 41 characters, more than a note takes (20)",
      "the author's note holds a heading: it is a few sentences of their own, not a section",
      "the author's note rests on nothing but their own word: it carries no [fact: …] or [source: …]",
    ]);
    expect(checkBrief({ ...BRIEF, authorNote: '  ' }, ctx)).toEqual(["the author's note is empty: leave it out where the author gave none"]);
  });

  test("a page carries the author's note word for word, and may state what it states", () => {
    const note = 'The first agency that paid me a minimum fee asked why the invoice still showed 140 words.';
    const b = { ...BRIEF, authorNote: note };
    expect(checkPage(`${DRAFT}\n## From the author\n\n> The first agency that paid me a minimum fee asked why\n> the invoice still showed 140 words.\n`, b)).toEqual([]);
    expect(checkPage(`${DRAFT}\n## From the author\n\nAn agency once asked why the invoice showed 140 words.\n`, b)).toEqual([
      `the page does not carry the author's note word for word: it is their own, and no draft rewrites it ("${note.slice(0, 60)}")`,
    ]);
  });

  test('a claim is said when most of its long words are', () => {
    expect(says('Wordbill applies the per-word rates and the minimum fees of each client.', "Wordbill applies each client's per-word rate and minimum fee.")).toBe(true);
    expect(says('Send invoices.', "Wordbill applies each client's per-word rate and minimum fee.")).toBe(false);
    expect(says('Anything.', 'Fast.')).toBe(true);
  });
});

describe('run in the fixture', () => {
  test('write, the ceiling, list', () => {
    const { dir, env } = makeProject();
    let r = run(['brief', 'write'], { cwd: dir, env, input: JSON.stringify(BRIEF) });
    expect(r.stdout.trim()).toBe('wrote the brief for /blog/per-word-minimum-fee (discovery/briefs/per-word-minimum-fee.md)');
    expect(run(['brief', 'write'], { cwd: dir, env, input: JSON.stringify(BRIEF) }).stderr).toMatch(/there is a brief for \/blog\/per-word-minimum-fee already/);
    run(['brief', 'write'], { cwd: dir, env, input: JSON.stringify({ ...BRIEF, questionId: 'q04', route: '/blog/attach-word-count' }) });
    r = run(['brief', 'write', '--date', '2026-12-24'], { cwd: dir, env, input: JSON.stringify({ ...BRIEF, questionId: 'q03', route: '/blog/third' }) });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/2 new page\(s\) were briefed in the last 4 week\(s\), the ceiling \(2\)/);
    expect(run(['brief', 'write', '--date', '2027-01-14'], { cwd: dir, env, input: JSON.stringify({ ...BRIEF, questionId: 'q03', route: '/blog/third' }) }).status).toBe(0);
    r = run(['brief', 'write'], { cwd: dir, env, input: JSON.stringify({ ...BRIEF, questionId: 'q05', route: '/features/formats' }) });
    expect(r.stderr).toMatch(/not directly in the articles folder/);
    const list = JSON.parse(run(['brief', 'list', '--json'], { cwd: dir, env }).stdout);
    expect(list.map((b) => [b.route, b.live])).toEqual([['/blog/attach-word-count', null], ['/blog/per-word-minimum-fee', null], ['/blog/third', null]]);
  });

  test('every brief names the author the settings give, and none is written while they name nobody', () => {
    const { dir, env } = makeProject();
    const note = 'I lost an agency once over an invoice that hid the word count.';
    expect(run(['brief', 'write'], { cwd: dir, env, input: JSON.stringify({ ...BRIEF, authorNote: note }) }).status).toBe(0);
    let text = readFileSync(join(dir, 'discovery/briefs/per-word-minimum-fee.md'), 'utf8');
    expect(parseBrief(text).author).toMatchObject({ name: 'Mara Lind', page: '/about', links: ['https://mara-lind.example'] });
    expect(parseBrief(text).authorNote).toBe(note);
    // A refresh keeps the note unless it is given again.
    expect(run(['brief', 'write', '--refresh', '--date', '2027-01-20'], { cwd: dir, env, input: JSON.stringify(BRIEF) }).status).toBe(0);
    text = readFileSync(join(dir, 'discovery/briefs/per-word-minimum-fee.md'), 'utf8');
    expect(parseBrief(text)).toMatchObject({ refreshed: '2027-01-20', authorNote: note });
    const settingsPath = join(dir, 'discovery-harness.json');
    const { author: _, ...rest } = JSON.parse(readFileSync(settingsPath, 'utf8'));
    writeFileSync(settingsPath, JSON.stringify(rest));
    const r = run(['brief', 'write'], { cwd: dir, env, input: JSON.stringify({ ...BRIEF, route: '/blog/second' }) });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/nobody is named as the page's author/);
  });

  test("a new page names the site's own pages it considered, as this week's evidence read them", () => {
    const { dir, env } = makeProject();
    run(['gaps'], { cwd: dir, env });
    let r = run(['brief', 'write'], { cwd: dir, env, input: JSON.stringify({ ...BRIEF, route: '/blog/minimum-fees' }) });
    expect(r.stderr).toMatch(/\/blog\/minimum-fees is a page the site has already: update it/);
    r = run(['brief', 'write'], { cwd: dir, env, input: JSON.stringify({ ...BRIEF, considered: [{ route: '/blog/nowhere', why: 'x' }] }) });
    expect(r.stderr).toMatch(/\/blog\/nowhere is not a page of the site/);
    expect(run(['brief', 'write'], { cwd: dir, env, input: JSON.stringify(BRIEF) }).status).toBe(0);
  });

  test('a page is live once an index take lists its address', () => {
    const { dir, env, ctx } = makeProject();
    expect(run(['brief', 'write'], { cwd: dir, env, input: JSON.stringify({ ...BRIEF, route: '/blog/minimum-fees' }) }).status).toBe(0);
    run(['index-status'], { cwd: dir, env });
    expect(JSON.parse(run(['brief', 'list', '--json'], { cwd: dir, env }).stdout)[0].live).toBe('https://wordbill.example/blog/minimum-fees');
    void ctx;
  });

  test('a draft goes on its own branch; the checkout is untouched', () => {
    const { dir, env } = makeProject();
    run(['brief', 'write'], { cwd: dir, env, input: JSON.stringify(BRIEF) });
    const head = git(['rev-parse', 'HEAD'], dir);
    const draft = join(dir, '..', `draft-${Date.now()}.md`);
    writeFileSync(draft, 'Agencies pay in 30 days.\n');
    expect(run(['brief', 'draft-branch', 'per-word-minimum-fee', '--draft', draft], { cwd: dir, env }).stderr).toMatch(/the page states 30/);
    writeFileSync(draft, DRAFT);
    const r = run(['brief', 'draft-branch', 'per-word-minimum-fee', '--draft', draft], { cwd: dir, env });
    expect(r.stdout).toMatch(/^put the brief and the draft on discovery\/page-per-word-minimum-fee/);
    expect(git(['rev-parse', 'HEAD'], dir)).toBe(head);
    expect(git(['branch', '--show-current'], dir)).toBe('main');
    expect(git(['show', '--name-only', '--format=', 'discovery/page-per-word-minimum-fee'], dir).split('\n').sort()).toEqual(['discovery/briefs/per-word-minimum-fee.md', 'discovery/drafts/per-word-minimum-fee.md']);
    expect(git(['status', '--porcelain'], dir)).toBe('?? discovery/briefs/');
    expect(run(['brief', 'draft-branch', 'per-word-minimum-fee', '--draft', draft], { cwd: dir, env }).stderr).toMatch(/exists already/);
  });
});
