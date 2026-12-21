/**
 * The crawler check's pure half: robots.txt read group by group as its standard reads
 * it, each crawler's access to the routes that matter, a page's words before
 * JavaScript, and the warnings in plain words.
 */
import { describe, expect, test } from 'vitest';

import { accessWarnings, allows, articleOf, briefLacks, canonicalOf, crawlerAccess, jsonLdNodes, parseRobots, parseSignals, rawPage, rulesFor, samePage } from './crawlers.mjs';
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
    expect(rulesFor(g, 'OAI-SearchBot')).toEqual({ rules: [{ allow: false, path: '/blog/*.pdf' }], own: true, signals: {} });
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
    expect(out.find((c) => c.token === 'GPTBot')).toEqual({ token: 'GPTBot', kind: 'training', maker: 'OpenAI', own: true, barred: [{ route: '/', rule: '/' }, { route: '/drafts/x', rule: '/' }], signals: {} });
    expect(out.find((c) => c.token === 'Claude-User').barred).toEqual([{ route: '/drafts/x', rule: '/drafts/' }]);
    expect(crawlerAccess('', ['/'], CRAWLERS).every((c) => !c.barred.length)).toBe(true);
  });
});

describe('Content-Signal', () => {
  const signalled = `Content-Signal: ai-train=no

User-agent: *
Content-Signal: search=yes, ai-input=no
Allow: /

User-agent: Googlebot
Allow: /
`;

  test('a line reads as yes or no per signal; an unknown value is left out', () => {
    expect(parseSignals('search=yes, AI-Input = no,ai-train=maybe')).toEqual({ search: 'yes', 'ai-input': 'no' });
    expect(parseSignals('')).toEqual({});
  });

  test("a group's signals go to its crawlers, over the lines before any group", () => {
    const g = parseRobots(signalled);
    expect(g.signals).toEqual({ 'ai-train': 'no' });
    expect(g[0].signals).toEqual({ search: 'yes', 'ai-input': 'no' });
    expect(g[0].rules).toEqual([{ allow: true, path: '/' }]);
    expect(rulesFor(g, 'Claude-User').signals).toEqual({ 'ai-train': 'no', search: 'yes', 'ai-input': 'no' });
    expect(rulesFor(g, 'Googlebot').signals).toEqual({ 'ai-train': 'no' });
  });

  test('ai-input=no for search and user crawlers is one warning; ai-train=no is none', () => {
    const crawlers = crawlerAccess(signalled, ['/'], CRAWLERS);
    const w = accessWarnings({ crawlers, pages: [], minWords: 50 });
    expect(w).toEqual(['robots.txt asks that the site\'s pages not be used in AI answers ("Content-Signal: ai-input=no", for 7 crawlers, OAI-SearchBot, ChatGPT-User, Claude-SearchBot among them). It is a wish, not a block, but a service that keeps it leaves the site out.']);
    expect(accessWarnings({ crawlers: crawlerAccess('User-agent: *\nContent-Signal: search=yes, ai-train=no\n', ['/'], CRAWLERS), pages: [], minWords: 50 })).toEqual([]);
  });
});

describe('what the brief asked for, on the served page', () => {
  const brief = { forTitle: { title: 'Minimum fees for small jobs' }, author: { name: 'Jana Nováková' }, unique: [], adds: [] };
  const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`;
  const page = (head) => `<html><head><title>Minimum fees for small jobs | Wordbill</title>${head}</head><body><h1>H</h1></body></html>`;

  test('JSON-LD blocks, arrays and @graph opened; a block that does not parse skipped', () => {
    const html = `${ld([{ '@type': 'WebSite' }, { '@graph': [{ '@type': 'Person', name: 'A' }] }])}<script type="application/ld+json">{oops</script>`;
    expect(jsonLdNodes(html).map((n) => n['@type'] ?? 'graph')).toEqual(['WebSite', 'graph', 'Person']);
  });

  test("the Article node, its author by name or by @id, a type in a list or as a full address", () => {
    const html = ld({ '@context': 'https://schema.org', '@graph': [{ '@type': ['BlogPosting'], headline: 'H', datePublished: '2026-12-01', author: { '@id': '#jana' } }, { '@id': '#jana', '@type': 'Person', name: 'Jana Nováková' }] });
    expect(articleOf(html)).toEqual({ headline: 'H', datePublished: '2026-12-01', dateModified: null, authors: ['Jana Nováková'] });
    expect(articleOf(ld({ '@type': 'https://schema.org/Article', author: 'X' })).authors).toEqual(['X']);
    expect(articleOf(ld({ '@type': 'WebPage' }))).toBe(null);
  });

  test('the canonical, resolved, and whether it is the page itself', () => {
    expect(canonicalOf('<link href="/blog/a/" rel="canonical">', 'https://w.example/blog/a')).toBe('https://w.example/blog/a/');
    expect(canonicalOf('<link rel="alternate" href="/x">', 'https://w.example/')).toBe(null);
    expect(samePage('https://w.example/blog/a/', 'https://W.example/blog/a#top')).toBe(true);
    expect(samePage('https://w.example/blog/a', 'https://w.example/blog/b')).toBe(false);
  });

  test('what the page lacks: the title, the Article, the author, a date; a brief without „Author and dates" asks no Article', () => {
    const good = page(ld({ '@type': 'Article', author: { '@type': 'Person', name: 'Jana Novakova ' }, datePublished: '2026-12-01', dateModified: '2026-12-10' }));
    expect(briefLacks(good, { ...brief, author: { name: 'Jana Novakova' } })).toEqual([]);
    expect(briefLacks(page(ld({ '@type': 'Article', author: { name: 'Someone' }, datePublished: '2026-12-01' })), brief)).toEqual(['Jana Nováková as the author in its structured data', 'dateModified in its structured data']);
    expect(briefLacks('<title>Fees</title>', brief)).toEqual(['its brief\'s title, "Minimum fees for small jobs"', 'the Article structured data']);
    expect(briefLacks('<title>Fees</title>', { forTitle: { title: null }, author: null })).toEqual([]);
  });

  test('the warnings: another page as canonical, and what the brief asked for', () => {
    const html = page('<link rel="canonical" href="https://w.example/blog/other">');
    const p = rawPage('/blog/a', html, brief, { url: 'https://w.example/blog/a' });
    expect(p).toMatchObject({ canonical: 'https://w.example/blog/other', elsewhere: true, lacks: ['the Article structured data'] });
    const w = accessWarnings({ crawlers: [], pages: [p], minWords: 0 });
    expect(w).toEqual([
      '/blog/a names another address as its main one (its "canonical" is https://w.example/blog/other), so search engines show that page instead.',
      '/blog/a lacks what its brief asked whoever builds the site for: the Article structured data.',
    ]);
  });
});

describe('a page before JavaScript, and the warnings', () => {
  const brief = { unique: [{ text: 'Wordbill applies each client’s minimum fee.' }], adds: [] };
  const words = (n) => Array.from({ length: n }, (_, i) => `word${i}`).join(' ');

  test("a page's words, title, heading, its brief's own lines and a noindex", () => {
    const full = `<html><head><title>Fees</title></head><body><main><h1>Minimum fees</h1><p>${words(60)} Wordbill applies each client’s minimum fee.</p></main></body></html>`;
    expect(rawPage('/a', full, brief)).toEqual({ route: '/a', read: true, words: 68, title: true, h1: true, missing: [], noindex: false, canonical: null, elsewhere: false, lacks: [] });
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
