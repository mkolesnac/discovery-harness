/**
 * posts: the rules a social post draft is held to (pure), what setup reads of the
 * site's profiles, then the tool in the fixture: due, write, list, show, posted,
 * dropped, send and check (Buffer, from its recordings), and the report.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, describe, expect, test } from 'vitest';

import { writeWeek } from '../../lib/history.mjs';
import { checkPost, formatPost, hashtagsIn, postLength, postRecord, postSlug, profilesIn } from '../../lib/post.mjs';
import { FIXTURE, cleanup, makeProject, run } from '../../tests/helpers.mjs';

afterAll(cleanup);

const BRIEF = JSON.parse(readFileSync(join(FIXTURE, 'brief.json'), 'utf8'));
const LIVE = 'https://wordbill.example/blog/per-word-minimum-fee';
const SOCIAL = [
  { network: 'linkedin', profile: 'https://www.linkedin.com/company/wordbill' },
  { network: 'x', profile: 'https://x.com/wordbill' },
];
const brief = { ...BRIEF, slug: 'per-word-minimum-fee', written: '2026-12-10', language: 'en' };
const POST = {
  kind: 'article',
  network: 'linkedin',
  language: 'en',
  article: 'per-word-minimum-fee',
  claims: [{ text: 'Translators bill a minimum fee whenever words times rate comes to less.' }, { text: 'Agencies expect the word count on the invoice.' }],
  text: `A small job still earns your minimum fee: when the words times your rate come to less, translators bill the minimum.\n\nAgencies expect the word count on the invoice, so keep it there even then. We worked one job through, start to finish:\n\n${LIVE}`,
};
const ctx = { social: SOCIAL, today: '2026-12-17', siteUrl: 'https://wordbill.example', brief, live: LIVE };

const ITEM = { id: 'w01-1a2b3c4d', week: '2026-W51', sourceKind: 'regulator', sourceName: 'Revenue Office', title: 'New reporting rule for payments to freelancers', url: 'https://revenue.example/news/freelancer-reporting', verdict: { verdict: 'explainer', note: 'A new duty' } };
const NEWS = {
  kind: 'news',
  network: 'x',
  language: 'en',
  item: ITEM.id,
  claims: [{ text: 'From 31 January 2027, a business reports each payment to a freelancer.', source: { url: ITEM.url, read: '2026-12-17' } }],
  text: `From 31 January 2027, a business reports each payment to a freelancer to the Revenue Office. ${ITEM.url}`,
};
const nctx = { social: SOCIAL, today: '2026-12-17', siteUrl: 'https://wordbill.example', item: ITEM, factSections: {}, watchList: { sources: [{ kind: 'news', address: 'https://translators-weekly.example/feed' }] } };

describe('the rules', () => {
  test('an article post that keeps them', () => {
    expect(checkPost(POST, ctx)).toEqual([]);
    expect(checkPost({ ...POST, text: POST.text.replace(`\n\n${LIVE}`, ''), linkInComment: true }, ctx)).toEqual([]);
  });

  test('a post says only what its page says, leads with its finding, and links to the page', () => {
    const p = { ...POST, claims: [{ text: 'Agencies expect the word count on the invoice.' }, { text: 'Wordbill saves 5 hours a week.' }], text: 'Most translators lose 5 hours a week on invoices.\n\nAgencies expect the word count on the invoice. https://elsewhere.example/post' };
    expect(checkPost(p, ctx)).toEqual([
      'claim "Wordbill saves 5 hours a week." is none of the brief\'s: a post says only what its page says',
      `the post links to its page: ${LIVE} (or set "linkInComment": true)`,
      'the post does not lead with its finding: its first paragraph says nothing of "Agencies expect the word count on the invoice."',
      'the post links to https://elsewhere.example/post: a post links only to its page, the item\'s official page or the site',
      'the post states 5, which no claim of the brief holds',
    ]);
  });

  test('a page not live yet, no profile there, no settings', () => {
    expect(checkPost(POST, { ...ctx, live: null })).toEqual(['the page /blog/per-word-minimum-fee is not live yet: a post links to a page readers can open']);
    expect(checkPost({ ...POST, network: 'bluesky' }, ctx)).toEqual(['the network "bluesky" is none the settings name a profile on (linkedin, x)']);
    expect(checkPost(POST, { ...ctx, social: [] })).toEqual(['the settings name no social profile: setup sets them (--set social=…)']);
    expect(checkPost({ ...POST, article: 'nope' }, { ...ctx, brief: null })).toEqual(['there is no brief nope']);
  });

  test("the network's length, the hashtags and the caps", () => {
    const long = { ...POST, network: 'x', text: `${POST.text} #invoicing #translators #freelance #agencies` };
    expect(checkPost(long, ctx)).toEqual([
      'the post holds 4 hashtags; a post takes 3 at most',
      `the post is ${postLength(long.text, 'x')} characters as X counts them; it takes at most 280`,
    ]);
    const mine = { kind: 'article', article: 'per-word-minimum-fee', version: '2026-12-10', network: 'linkedin', written: '2026-11-01' };
    expect(checkPost(POST, { ...ctx, existing: [mine] })).toEqual(['the page has a LinkedIn post already']);
    expect(checkPost(POST, { ...ctx, brief: { ...brief, refreshed: '2026-12-16' }, existing: [mine] })).toEqual([]);
    const week = ['a', 'b', 'c'].map((s) => ({ kind: 'news', item: s, network: 'x', written: '2026-12-15' }));
    expect(checkPost(POST, { ...ctx, existing: week })).toEqual(['3 post draft(s) were written this week, the most a week takes (3)']);
  });

  test('a news post rests on the official page, never on news, and comes once a week', () => {
    expect(checkPost(NEWS, nctx)).toEqual([]);
    expect(checkPost(NEWS, { ...nctx, item: { ...ITEM, verdict: { verdict: 'none', note: 'x' } } })).toEqual(['the weekly run weighed the item as nothing to act on: a post is about an item worth an explainer, an update, a tutorial or a question']);
    const fromNews = { ...NEWS, claims: [{ text: NEWS.claims[0].text, source: { url: 'https://translators-weekly.example/2026/rule', read: '2026-12-17' } }] };
    expect(checkPost(fromNews, nctx)).toEqual([
      'claim "From 31 January 2027, a business reports each payment to a f": translators-weekly.example is news on the watch list, a signal and never a source; cite the official text or the page the news reports on',
      `no claim rests on the item's own page (${ITEM.url}), read before drafting`,
    ]);
    expect(checkPost(NEWS, { ...nctx, item: { ...ITEM, sourceKind: 'news' } })).toEqual(['the item is a news story: news is a signal, never what a post rests on; post about the official page it reports on']);
    expect(checkPost(NEWS, { ...nctx, existing: [{ kind: 'news', item: 'w02-other', network: 'x', written: '2026-12-16' }] })).toEqual(["this week's news posts are about 1 item(s) already, the most a week takes (1)"]);
    expect(checkPost({ ...NEWS, network: 'linkedin' }, { ...nctx, existing: [{ kind: 'news', item: ITEM.id, network: 'x', written: '2026-12-16' }] })).toEqual([]);
    expect(checkPost({ ...NEWS, item: 'w09-gone' }, { ...nctx, item: null })).toEqual(['no week of the watch list holds the item w09-gone']);
  });

  test('lengths, hashtags, slugs and the copy the owner reads', () => {
    expect(postLength(`Read it ${LIVE}`, 'x')).toBe(8 + 23);
    expect(postLength(`Read it ${LIVE}`, 'bluesky')).toBe(8 + LIVE.length);
    expect(hashtagsIn('Fees #invoicing, and #freelance.\n#a1 not#this')).toEqual(['invoicing', 'freelance', 'a1']);
    expect(postSlug(POST)).toBe('article-linkedin-per-word-minimum-fee');
    expect(postSlug(NEWS, ['news-x-w01-1a2b3c4d'])).toBe('news-x-w01-1a2b3c4d-2');
    const rec = postRecord(POST, { brief, live: LIVE, today: '2026-12-17', slug: 'article-linkedin-per-word-minimum-fee' });
    expect(rec).toMatchObject({ version: '2026-12-10', route: '/blog/per-word-minimum-fee', link: LIVE, status: 'drafted' });
    expect(rec.claims[1]).toEqual({ text: 'Agencies expect the word count on the invoice.', source: { url: 'https://translatorsforum.example/t/minimum-fees', read: '2026-12-17' } });
    const md = formatPost(rec, SOCIAL[0].profile);
    expect(md).toContain('# LinkedIn post about the page /blog/per-word-minimum-fee');
    expect(md).toContain('- Post it from: https://www.linkedin.com/company/wordbill');
    expect(md).toContain('- (the finding) Translators bill a minimum fee whenever words times rate comes to less. [source: https://translatorsforum.example/t/minimum-fees, read 2026-12-17]');
  });

  test("the profiles a site links to: one per network, share links aside", () => {
    const html = '<a href="https://www.linkedin.com/company/wordbill/">in</a> <a href="https://twitter.com/wordbill">x</a> <a href="https://www.facebook.com/sharer/sharer.php?u=x">share</a> <a href="https://bsky.app/profile/a.example">a</a> <a href="https://bsky.app/profile/b.example">b</a>';
    expect(profilesIn(html)).toEqual([
      { network: 'linkedin', profile: 'https://www.linkedin.com/company/wordbill' },
      { network: 'x', profile: 'https://x.com/wordbill' },
    ]);
  });
});

describe('run in the fixture', () => {
  test('due, write, post, drop, and the report shows them', () => {
    const { dir, env, ctx: c } = makeProject();
    expect(run(['brief', 'write'], { cwd: dir, env, input: JSON.stringify({ ...BRIEF, route: '/blog/minimum-fees' }) }).status).toBe(0);
    let due = JSON.parse(run(['posts', 'due', '--json'], { cwd: dir, env }).stdout);
    expect(due.articles).toEqual([]);
    const draft = { ...POST, article: 'minimum-fees', text: POST.text.replace(LIVE, 'https://wordbill.example/blog/minimum-fees') };
    let r = run(['posts', 'write'], { cwd: dir, env, input: JSON.stringify(draft) });
    expect(r.status).toBe(1);
    expect(r.stdout).toContain('is not live yet');

    run(['index-status'], { cwd: dir, env });
    due = JSON.parse(run(['posts', 'due', '--json'], { cwd: dir, env }).stdout);
    expect(due.articles.map((a) => [a.slug, a.live, a.networks])).toEqual([['minimum-fees', 'https://wordbill.example/blog/minimum-fees', ['linkedin', 'x']]]);
    expect(due.cap).toMatchObject({ max: 3, writtenThisWeek: 0 });
    expect(due.pagesToPost).toBe(1);

    r = run(['posts', 'write'], { cwd: dir, env, input: JSON.stringify(draft) });
    expect(r.status).toBe(0);
    const [first, path] = r.stdout.trim().split('\n');
    expect(first).toBe('wrote article-linkedin-minimum-fees');
    expect(readFileSync(path, 'utf8')).toContain('- Post it from: https://www.linkedin.com/company/wordbill');
    expect(run(['posts', 'write'], { cwd: dir, env, input: JSON.stringify(draft) }).stdout).toContain('the page has a LinkedIn post already');
    expect(JSON.parse(run(['posts', 'due', '--json'], { cwd: dir, env }).stdout).articles[0].networks).toEqual(['x']);

    // A watch item weighed as worth an explainer, and a news post about it.
    writeWeek(c.historyDir, '2026-W51', 'watch', { week: '2026-W51', checkedAt: '2026-12-17', items: [{ id: ITEM.id, source: 'w01', kind: 'regulator', sourceName: 'Revenue Office', title: ITEM.title, url: ITEM.url, due: '2027-01-31' }], verdicts: { [ITEM.id]: ITEM.verdict } });
    due = JSON.parse(run(['posts', 'due', '--json'], { cwd: dir, env }).stdout);
    expect(due.news.map((n) => [n.item, n.verdict, n.networks])).toEqual([[ITEM.id, 'explainer', ['linkedin', 'x']]]);
    expect(run(['posts', 'write'], { cwd: dir, env, input: JSON.stringify(NEWS) }).stdout.trim().split('\n')[0]).toBe(`wrote news-x-${ITEM.id}`);

    let report = readFileSync(JSON.parse(run(['report', '--json'], { cwd: dir, env }).stdout).path, 'utf8');
    expect(report).toContain('2 posts for your social profiles wait for you to post, or to tell the weekly run to drop.');
    expect(report).toContain('## Posts for your social profiles');
    expect(report).toContain('| LinkedIn | the page /blog/minimum-fees | 2026-12-17 | not posted yet |');

    expect(run(['posts', 'posted', 'article-linkedin-minimum-fees', '--url', 'https://www.linkedin.com/feed/update/urn:li:activity:1'], { cwd: dir, env }).stdout.trim()).toBe('article-linkedin-minimum-fees: posted 2026-12-17 at https://www.linkedin.com/feed/update/urn:li:activity:1');
    expect(run(['posts', 'dropped', `news-x-${ITEM.id}`, '--why', 'too early'], { cwd: dir, env }).stdout.trim()).toBe(`news-x-${ITEM.id}: dropped 2026-12-17: too early`);
    expect(run(['posts', 'list'], { cwd: dir, env }).stdout.trim().split('\n')).toEqual([
      'article-linkedin-minimum-fees: LinkedIn post about /blog/minimum-fees, posted 2026-12-17 at https://www.linkedin.com/feed/update/urn:li:activity:1',
      `news-x-${ITEM.id}: X post about "${ITEM.title}", dropped 2026-12-17: too early`,
    ]);
    report = readFileSync(JSON.parse(run(['report', '--json'], { cwd: dir, env }).stdout).path, 'utf8');
    expect(report).not.toContain('wait for you to post, or to tell');
    expect(report).toContain('| LinkedIn | the page /blog/minimum-fees | 2026-12-17 | posted 2026-12-17 at https://www.linkedin.com/feed/update/urn:li:activity:1 |');
    expect(run(['posts', 'show', 'article-linkedin-minimum-fees'], { cwd: dir, env }).stdout).toContain('## The text to post');
  });

  test('a draft the owner approved goes to Buffer as a draft, and the weekly check follows it', () => {
    const { dir, env, ctx: c } = makeProject();
    expect(run(['brief', 'write'], { cwd: dir, env, input: JSON.stringify({ ...BRIEF, route: '/blog/minimum-fees' }) }).status).toBe(0);
    run(['index-status'], { cwd: dir, env });
    const link = 'https://wordbill.example/blog/minimum-fees';
    const li = { ...POST, article: 'minimum-fees', text: POST.text.replace(LIVE, link) };
    const x = { ...li, network: 'x', text: `A small job still earns your minimum fee: when the words times your rate come to less, translators bill the minimum. ${link}` };
    expect(run(['posts', 'write'], { cwd: dir, env, input: JSON.stringify(li) }).status).toBe(0);
    expect(run(['posts', 'write'], { cwd: dir, env, input: JSON.stringify(x) }).status).toBe(0);
    expect(JSON.parse(run(['posts', 'due', '--json'], { cwd: dir, env }).stdout).scheduler).toEqual({ name: 'buffer', keySet: true });

    expect(run(['posts', 'send', 'article-linkedin-minimum-fees'], { cwd: dir, env }).status).toBe(2);
    let r = run(['posts', 'send', 'article-linkedin-minimum-fees', '--approved'], { cwd: dir, env });
    expect(r.stdout.trim()).toBe('article-linkedin-minimum-fees: in Buffer since 2026-12-17 as a draft: schedule it there');
    r = run(['posts', 'send', 'article-linkedin-minimum-fees', '--approved'], { cwd: dir, env });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('only a draft not posted yet is handed over');
    expect(run(['posts', 'send', 'article-x-minimum-fees', '--approved'], { cwd: dir, env }).status).toBe(0);
    const kept = JSON.parse(readFileSync(join(c.stateDir, 'posts', 'article-x-minimum-fees.json'), 'utf8'));
    expect(kept.scheduler).toEqual({ name: 'buffer', id: 'post-x-1', channel: 'https://x.com/wordbill', sent: '2026-12-17', state: 'draft' });

    let report = readFileSync(JSON.parse(run(['report', '--json'], { cwd: dir, env }).stdout).path, 'utf8');
    expect(report).toContain('2 posts you approved wait as drafts in your scheduler for you to schedule.');
    expect(report).not.toContain('for you to post, or to tell the weekly run to drop');

    expect(run(['posts', 'check'], { cwd: dir, env }).stdout.trim().split('\n')).toEqual([
      'article-linkedin-minimum-fees: posted 2026-12-17 at https://www.linkedin.com/feed/update/urn:li:activity:2',
      'article-x-minimum-fees: in Buffer since 2026-12-17, scheduled there',
    ]);

    // Removed in Buffer: the draft waits for the owner again. Failed there: the report says so.
    const path = join(c.stateDir, 'posts', 'article-x-minimum-fees.json');
    const failed = JSON.parse(readFileSync(path, 'utf8'));
    writeFileSync(path, JSON.stringify({ ...failed, scheduler: { ...failed.scheduler, id: 'post-failed' } }));
    expect(run(['posts', 'check'], { cwd: dir, env }).stdout.trim()).toBe('article-x-minimum-fees: in Buffer since 2026-12-17, where it failed: The channel needs reconnecting');
    report = readFileSync(JSON.parse(run(['report', '--json'], { cwd: dir, env }).stdout).path, 'utf8');
    expect(report).toContain('1 post you approved failed to go out from your scheduler: open it there to see why.');
    writeFileSync(path, JSON.stringify({ ...failed, scheduler: { ...failed.scheduler, id: 'post-gone' } }));
    expect(run(['posts', 'check'], { cwd: dir, env }).stdout.trim()).toBe('article-x-minimum-fees: not posted yet (removed from Buffer 2026-12-17)');
    expect(JSON.parse(run(['posts', 'due', '--json'], { cwd: dir, env }).stdout).waiting).toEqual(['article-x-minimum-fees']);
    expect(run(['posts', 'check'], { cwd: dir, env }).stdout.trim()).toBe('no post waits in a scheduler');
  });

  test('no scheduler, or no key: nothing is handed over', () => {
    const { dir, env } = makeProject();
    expect(run(['brief', 'write'], { cwd: dir, env, input: JSON.stringify({ ...BRIEF, route: '/blog/minimum-fees' }) }).status).toBe(0);
    run(['index-status'], { cwd: dir, env });
    const draft = { ...POST, article: 'minimum-fees', text: POST.text.replace(LIVE, 'https://wordbill.example/blog/minimum-fees') };
    expect(run(['posts', 'write'], { cwd: dir, env, input: JSON.stringify(draft) }).status).toBe(0);
    const noKey = { ...env, BUFFER_API_KEY: '' };
    let r = run(['posts', 'send', 'article-linkedin-minimum-fees', '--approved'], { cwd: dir, env: noKey });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('no Buffer key: put BUFFER_API_KEY in the key file');
    run(['setup', '--yes', '--set', 'scheduler=none'], { cwd: dir, env });
    r = run(['posts', 'send', 'article-linkedin-minimum-fees', '--approved'], { cwd: dir, env });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('the settings send no post to a scheduler');
    expect(JSON.parse(run(['posts', 'due', '--json'], { cwd: dir, env }).stdout).scheduler).toEqual({ name: 'none', keySet: false });
  });

  test('no profiles set: nothing is due, and a draft is refused', () => {
    const { dir, env } = makeProject();
    run(['setup', '--yes', '--set', 'social='], { cwd: dir, env });
    expect(run(['posts', 'due'], { cwd: dir, env }).stdout.trim()).toBe('the owner posts on no social network: nothing is due');
    expect(run(['posts', 'write'], { cwd: dir, env, input: JSON.stringify(POST) }).stdout.trim()).toBe('the settings name no social profile: setup sets them (--set social=…)');
    expect(run(['posts', 'list'], { cwd: dir, env }).stdout.trim()).toBe('no drafts yet');
    expect(run(['posts', 'post'], { cwd: dir, env }).status).toBe(2);
  });
});
