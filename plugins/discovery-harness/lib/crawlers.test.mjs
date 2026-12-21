/**
 * The crawler check's pure half: robots.txt read group by group as its standard reads
 * it, each crawler's access to the routes that matter, a page's words before
 * JavaScript, and the warnings in plain words.
 */
import { describe, expect, test } from 'vitest';

import { accessWarnings, allows, crawlerAccess, parseRobots, rawPage, rulesFor } from './crawlers.mjs';
import { CRAWLERS } from './defaults.mjs';

const robots = `# the site's rules
User-agent: *
Disallow: /drafts/
Allow: /drafts/public$

User-agent: GPTBot
User-agent: CCBot
Disallow: /

User-agent: OAI-SearchBot
Disallow: /blog/*.pdf
`;

describe('robots.txt', () => {
  test('groups, with several agents to a group and comments dropped', () => {
    const g = parseRobots(robots);
    expect(g.map((x) => x.agents)).toEqual([['*'], ['gptbot', 'ccbot'], ['oai-searchbot']]);
    expect(g[0].rules).toEqual([{ allow: false, path: '/drafts/' }, { allow: true, path: '/drafts/public$' }]);
    expect(parseRobots('User-agent: *\nDisallow:\n')[0].rules).toEqual([]);
  });

  test('a crawler named in a group obeys that group alone, not the "*" one', () => {
    const g = parseRobots(robots);
    expect(rulesFor(g, 'OAI-SearchBot')).toEqual({ rules: [{ allow: false, path: '/blog/*.pdf' }], own: true });
    expect(rulesFor(g, 'Claude-SearchBot').own).toBe(false);
    expect(allows(rulesFor(g, 'OAI-SearchBot').rules, '/drafts/x').allowed).toBe(true);
    expect(allows(rulesFor(g, 'Claude-SearchBot').rules, '/drafts/x')).toEqual({ allowed: false, rule: '/drafts/' });
  });

  test('the longest rule wins, an Allow wins a tie, * and $ match as the standard says', () => {
    const rules = parseRobots(robots)[0].rules;
    expect(allows(rules, '/drafts/public').allowed).toBe(true);
    expect(allows(rules, '/drafts/public/more').allowed).toBe(false);
    expect(allows([{ allow: false, path: '/a' }, { allow: true, path: '/a' }], '/a').allowed).toBe(true);
    expect(allows([{ allow: false, path: '/blog/*.pdf' }], '/blog/x/y.pdf').allowed).toBe(false);
    expect(allows([{ allow: false, path: '/blog/*.pdf' }], '/blog/x').allowed).toBe(true);
    expect(allows([{ allow: false, path: '/p+q(1)' }], '/p+q(1)').allowed).toBe(false);
    expect(allows([], '/').allowed).toBe(true);
  });

  test("each crawler's access to the routes that matter; no robots.txt bars none", () => {
    const out = crawlerAccess(robots, ['/', '/drafts/x'], CRAWLERS);
    expect(out.find((c) => c.token === 'GPTBot')).toEqual({ token: 'GPTBot', kind: 'training', maker: 'OpenAI', own: true, barred: [{ route: '/', rule: '/' }, { route: '/drafts/x', rule: '/' }] });
    expect(out.find((c) => c.token === 'Claude-User').barred).toEqual([{ route: '/drafts/x', rule: '/drafts/' }]);
    expect(crawlerAccess('', ['/'], CRAWLERS).every((c) => !c.barred.length)).toBe(true);
  });
});

describe('a page before JavaScript, and the warnings', () => {
  const brief = { unique: [{ text: 'Wordbill applies each client’s minimum fee.' }], adds: [] };
  const words = (n) => Array.from({ length: n }, (_, i) => `word${i}`).join(' ');

  test("a page's words, title, heading, its brief's own lines and a noindex", () => {
    const full = `<html><head><title>Fees</title></head><body><main><h1>Minimum fees</h1><p>${words(60)} Wordbill applies each client’s minimum fee.</p></main></body></html>`;
    expect(rawPage('/a', full, brief)).toEqual({ route: '/a', read: true, words: 68, title: true, h1: true, missing: [], noindex: false });
    const empty = '<html><head><title>Fees</title><meta name="robots" content="noindex, follow"></head><body><div id="app"></div><script>render()</script></body></html>';
    expect(rawPage('/b', empty, brief)).toMatchObject({ words: 0, h1: false, missing: ['Wordbill applies each client’s minimum fee.'], noindex: true });
    expect(rawPage('/c', full, brief, { robotsTag: 'none' }).noindex).toBe(true);
    expect(rawPage('/d', null, brief)).toEqual({ route: '/d', read: false });
  });

  test('warnings name the crawler, its maker and the rule; training crawlers are never one', () => {
    const crawlers = crawlerAccess(robots, ['/', '/drafts/x'], CRAWLERS);
    const pages = [
      rawPage('/b', '<html><body><div id="app"></div></body></html>', brief),
      rawPage('/c', `<html><head><title>T</title></head><body><h1>H</h1><p>${words(60)}</p></body></html>`, brief, { robotsTag: 'noindex' }),
    ];
    const w = accessWarnings({ crawlers, pages, minWords: 50 });
    expect(w).toContain(`Anthropic's search crawler (Claude-SearchBot) may not read /drafts/x: robots.txt bars it (the "*" group, "Disallow: /drafts/").`);
    expect(w).toContain(`OpenAI's fetcher for its users (ChatGPT-User) may not read /drafts/x: robots.txt bars it (the "*" group, "Disallow: /drafts/").`);
    expect(w.some((l) => l.includes('GPTBot') || l.includes('CCBot'))).toBe(false);
    expect(w).toContain('/b holds 0 words before JavaScript runs: crawlers that run none, as some AI crawlers do, find it nearly empty.');
    expect(w).toContain('/c asks search engines not to show it (a "noindex").');
    expect(w).toContain('/c lacks, before JavaScript runs, what its brief says only the product can say: "Wordbill applies each client’s minimum fee".');
    expect(accessWarnings({ crawlers: crawlerAccess('', ['/'], CRAWLERS), pages: [], minWords: 50 })).toEqual([]);
  });
});
