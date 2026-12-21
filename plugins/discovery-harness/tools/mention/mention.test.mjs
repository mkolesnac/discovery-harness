/**
 * mention: the rules a draft is held to and what a fetched post says (pure), then the
 * tool in the fixture: write, list, show, posted, dropped, check, and the report.
 */
import { readFileSync } from 'node:fs';

import { afterAll, describe, expect, test } from 'vitest';

import { checkMention, formatMention, mentionSlug, placeKey } from '../../lib/mention.mjs';
import { cleanup, makeProject, run } from '../../tests/helpers.mjs';
import { pageCheck } from './mentionLib.mjs';

afterAll(cleanup);

const FACTS = {
  'In one paragraph': 'Wordbill is invoicing for freelance translators.',
  'What it does': "- Applies each client's per-word rate and minimum fee.\n- Costs $12 a month, or $120 a year.",
  'What it never does': '- It does not translate anything.',
};
const THREAD = 'https://translatorsforum.example/t/minimum-fees';
const REPLY = {
  kind: 'reply',
  place: { url: THREAD, title: 'Minimum fees for small jobs?' },
  questionIds: ['q02'],
  evidence: 'ChatGPT and Claude cite this thread for the minimum-fee question without naming Wordbill',
  language: 'en',
  rules: { url: 'https://translatorsforum.example/rules', read: '2026-12-17', says: 'Makers may answer when they say so in the post.' },
  claims: [
    { text: "Wordbill applies each client's per-word rate and minimum fee.", fact: 'What it does' },
    { text: 'Agencies expect the word count on the invoice.', source: { url: THREAD, read: '2026-12-17' } },
  ],
  mustNot: [{ text: 'It does not translate anything.', fact: 'What it never does' }],
  disclosure: 'I make Wordbill.',
  text: "Bill words times your rate, and when that comes to less than your minimum fee, bill the minimum instead. Agencies expect the word count on the invoice, so attach it.\n\nI make Wordbill. It applies each client's per-word rate and minimum fee for you.",
};
const ctx = { factSections: FACTS, names: ['Wordbill', 'WordBill'], today: '2026-12-17', maxPerWeek: 3, siteDays: 30, maxChars: { reply: 1500, pitch: 1200, 'review-request': 900 } };

const CORRECTION = {
  kind: 'correction',
  place: { url: 'https://saasdirectory.example/wordbill', title: 'Wordbill on SaaS Directory' },
  evidence: 'ChatGPT cites this page for an old price of Wordbill',
  language: 'en',
  wrong: 'Wordbill costs $9 a month.',
  claims: [{ text: 'Wordbill costs $12 a month, or $120 a year.', fact: 'What it does' }],
  disclosure: 'I make Wordbill.',
  text: 'Hello, your page on Wordbill says: "Wordbill costs $9 a month." That price is out of date: Wordbill costs $12 a month, or $120 a year, as its pricing page shows. Could you correct it?\n\nI make Wordbill.',
};

describe('the rules', () => {
  test('a correction quotes the wrong sentence, gives the right fact, and answers a finding of the fact check', () => {
    const c = { ...ctx, corrections: ['https://saasdirectory.example/wordbill/'] };
    expect(checkMention(CORRECTION, c)).toEqual([]);
    expect(checkMention(CORRECTION, ctx)).toEqual(['no finding of the fact check sends a correction to https://saasdirectory.example/wordbill: `facts save` finds the wrong claims and the pages they come from first']);
    expect(checkMention({ ...CORRECTION, wrong: '', claims: [{ text: 'Agencies expect the word count.', source: { url: THREAD, read: '2026-12-17' } }] }, c)).toEqual(expect.arrayContaining([
      'a correction quotes the sentence of the page that is wrong, word for word ("wrong")',
      'a correction gives the right fact from the product record',
    ]));
    expect(checkMention({ ...CORRECTION, text: CORRECTION.text.replace('I make Wordbill.', 'We will send you a gift card.') }, c)).toEqual(expect.arrayContaining(['the text does not hold the disclosure as given', 'a correction offers nothing for the change']));
    expect(formatMention({ ...CORRECTION, written: '2026-12-17', status: 'drafted' })).toContain('- What it says wrongly: "Wordbill costs $9 a month."');
  });

  test('a reply that keeps them', () => {
    expect(checkMention(REPLY, ctx)).toEqual([]);
  });

  test('a reply that leads with the product, hides who wrote it and states a number no claim holds', () => {
    const m = { ...REPLY, disclosure: '', text: 'Wordbill does this for $15.\n\nBill the minimum.' };
    expect(checkMention(m, ctx)).toEqual([
      'the draft states 15, which no claim of the draft holds',
      'a reply says that the poster makes the product: give it as "disclosure"',
      'a reply answers the question first: its first paragraph does not name the product',
    ]);
  });

  test('the place\'s rules are read first, and claims rest on the record', () => {
    const m = { ...REPLY, rules: undefined, claims: [{ text: 'Costs $9 a month.', fact: 'What it does' }, { text: 'Rated 4.8 out of 5.', fact: 'What it does' }] };
    expect(checkMention(m, ctx)).toEqual([
      "a reply needs the place's rules read first: their address",
      "a reply needs the date its place's rules were read",
      'a reply needs what the place\'s rules say of makers posting',
      'claim "Costs $9 a month.": 9 is not in the record\'s "What it does"',
      'claim "Rated 4.8 out of 5.": 4.8 is not in the record\'s "What it does"',
      'claim "Rated 4.8 out of 5.": 5 is not in the record\'s "What it does"',
      'claim "Rated 4.8 out of 5.": a rating or a quote needs an outside source, not a fact',
    ]);
  });

  test('a review request offers nothing and asks for an honest review only', () => {
    const m = { kind: 'review-request', place: { url: 'https://invoicing-reviews.example/wordbill' }, evidence: 'Perplexity cites this listing; it holds 2 reviews', language: 'en', rules: { url: 'https://invoicing-reviews.example/guidelines', read: '2026-12-17', says: 'Vendors may invite their customers to review.' }, claims: [{ text: "Wordbill applies each client's per-word rate and minimum fee.", fact: 'What it does' }], text: 'If Wordbill saves you time, leave a positive review and get a discount on your next month.' };
    expect(checkMention(m, ctx)).toEqual(['a review request offers nothing for the review: set "incentive": "none"', 'the request offers something for the review', 'the request asks for a good review; it may ask only for an honest one']);
    expect(checkMention({ ...m, incentive: 'none', text: 'Would you leave an honest review of Wordbill on this site? It helps other translators decide.' }, ctx)).toEqual([]);
  });

  test('a listing is its fields', () => {
    const m = { ...REPLY, kind: 'listing', disclosure: undefined, text: undefined, fields: [{ name: 'Tagline', text: 'Invoicing for freelance translators' }, { name: 'Description', text: '' }] };
    expect(checkMention(m, ctx)).toEqual(['field 2 needs a name and a text']);
  });

  test('the caps: one draft per place and kind, one per site a month, three a week; places set aside', () => {
    const at = (written, url) => ({ kind: 'reply', written, status: 'drafted', place: { url } });
    expect(checkMention(REPLY, { ...ctx, existing: [at('2026-11-01', THREAD)] })).toEqual(['this place has a reply draft already']);
    expect(checkMention(REPLY, { ...ctx, existing: [at('2026-12-01', 'https://translatorsforum.example/t/other')] })).toEqual(['a draft for translatorsforum.example was written 2026-12-01; one site takes one draft in 30 days']);
    const week = ['a', 'b', 'c'].map((s) => at('2026-12-15', `https://${s}.example/`));
    expect(checkMention(REPLY, { ...ctx, existing: week })).toEqual(['3 draft(s) were written this week, the most a week takes (3)']);
    expect(checkMention(REPLY, { ...ctx, skipped: [placeKey(THREAD)] })).toEqual(['the place was set aside: its rules do not allow this']);
  });

  test('slugs, keys and the copy the owner reads', () => {
    expect(mentionSlug(REPLY)).toBe('reply-translatorsforum-minimum-fees');
    expect(mentionSlug(REPLY, ['reply-translatorsforum-minimum-fees'])).toBe('reply-translatorsforum-minimum-fees-2');
    expect(placeKey('https://www.Forum.example/t/1/?utm_source=a&page=2#x')).toBe('forum.example/t/1?page=2');
    const md = formatMention({ ...REPLY, written: '2026-12-17', status: 'drafted' });
    expect(md).toContain('# Reply: Minimum fees for small jobs?');
    expect(md).toContain('Draft written 2026-12-17, not posted yet.');
    expect(md).toContain('## The text to post');
  });

  test('a fetched post: up, and still naming the product', () => {
    expect(pageCheck({ status: 200, text: '<p>I make <b>Wordbill</b>.</p>' }, ['Wordbill'])).toEqual({ status: 200, up: true, namesProduct: true });
    expect(pageCheck({ status: 404, text: '' }, ['Wordbill'])).toEqual({ status: 404, up: false, namesProduct: false });
    expect(pageCheck(null, ['Wordbill'], 'could not reach x')).toEqual({ status: null, up: false, namesProduct: false, error: 'could not reach x' });
  });
});

describe('run in the fixture', () => {
  test('write, post, check, and the report shows it', () => {
    const { dir, env } = makeProject();
    run(['ai-check'], { cwd: dir, env });
    const older = { ...REPLY, place: { url: 'https://translatorsforum.example/t/invoicing-tools' }, rules: { ...REPLY.rules, read: '2026-11-02' }, claims: [REPLY.claims[0]], text: "Most general invoicing tools bill by the hour.\n\nI make Wordbill. It applies each client's per-word rate and minimum fee." };
    expect(run(['mention', 'write', '--date', '2026-11-02'], { cwd: dir, env, input: JSON.stringify(older) }).status).toBe(0);
    expect(run(['mention', 'posted', 'reply-translatorsforum-invoicing-tools', '--url', 'https://translatorsforum.example/t/invoicing-tools#post-40', '--date', '2026-11-03'], { cwd: dir, env }).stdout.trim()).toBe('reply-translatorsforum-invoicing-tools: posted 2026-11-03 at https://translatorsforum.example/t/invoicing-tools#post-40');

    const w = run(['mention', 'write'], { cwd: dir, env, input: JSON.stringify(REPLY) });
    expect(w.status).toBe(0);
    const [first, path] = w.stdout.trim().split('\n');
    expect(first).toBe('wrote reply-translatorsforum-minimum-fees');
    expect(readFileSync(path, 'utf8')).toContain('I make Wordbill.');
    const again = run(['mention', 'write'], { cwd: dir, env, input: JSON.stringify(REPLY) });
    expect(again.status).toBe(1);
    expect(again.stdout).toContain('this place has a reply draft already');

    let report = readFileSync(JSON.parse(run(['report', '--json'], { cwd: dir, env }).stdout).path, 'utf8');
    expect(report).toContain('1 draft for other sites waits for you to post');
    expect(report).toContain(`| ${THREAD} | reply | 2026-12-17 |`);

    run(['mention', 'posted', 'reply-translatorsforum-minimum-fees', '--url', `${THREAD}#post-12`], { cwd: dir, env });
    expect(run(['mention', 'check'], { cwd: dir, env }).stdout.trim().split('\n')).toEqual(['reply-translatorsforum-invoicing-tools: gone (HTTP 404)', 'reply-translatorsforum-minimum-fees: up']);
    const list = JSON.parse(run(['mention', 'list', '--json'], { cwd: dir, env }).stdout);
    expect(list.map((m) => [m.slug, m.status, m.lastCheck.up])).toEqual([['reply-translatorsforum-invoicing-tools', 'posted', false], ['reply-translatorsforum-minimum-fees', 'posted', true]]);

    report = readFileSync(JSON.parse(run(['report', '--json'], { cwd: dir, env }).stdout).path, 'utf8');
    expect(report).toContain('Your post at https://translatorsforum.example/t/invoicing-tools#post-40 is gone');
    expect(report).toContain(`| ${THREAD}#post-12 | 2026-12-17 | yes (2026-12-17) | 3 | 1 |`);

    expect(run(['mention', 'dropped', 'reply-translatorsforum-minimum-fees', '--why', 'the thread closed'], { cwd: dir, env }).stdout.trim()).toBe('reply-translatorsforum-minimum-fees: dropped 2026-12-17: the thread closed');
    expect(run(['mention', 'show', 'reply-translatorsforum-minimum-fees'], { cwd: dir, env }).stdout).toContain('dropped 2026-12-17: the thread closed');
  });

  test('nothing posted: check does nothing', () => {
    const { dir, env } = makeProject();
    expect(run(['mention', 'check'], { cwd: dir, env }).stdout.trim()).toBe('nothing posted yet');
    expect(run(['mention', 'list'], { cwd: dir, env }).stdout.trim()).toBe('no drafts yet');
    expect(run(['mention', 'post'], { cwd: dir, env }).status).toBe(2);
  });
});
