/**
 * index-status: sitemaps and Google's states in plain words (pure), then the tool run
 * against the fixture's recorded site and URL inspections.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, describe, expect, test } from 'vitest';

import { cleanup, FIXTURE, makeProject, run } from '../../tests/helpers.mjs';
import { defaultSitemaps, indexRecord, parseSitemap, plainState, sitemapsFromRobots } from './indexStatusLib.mjs';

afterAll(cleanup);

describe('sitemaps', () => {
  test('robots.txt names them', () => {
    expect(sitemapsFromRobots('User-agent: *\nSitemap: https://a.example/s.xml\nsitemap:https://a.example/t.xml\n')).toEqual(['https://a.example/s.xml', 'https://a.example/t.xml']);
    expect(sitemapsFromRobots(null)).toEqual([]);
    expect(defaultSitemaps('https://a.example/')).toEqual(['https://a.example/sitemap.xml', 'https://a.example/sitemap-index.xml']);
  });

  test('an index and a url set', () => {
    expect(parseSitemap('<sitemapindex><sitemap><loc> https://a.example/0.xml </loc></sitemap></sitemapindex>')).toEqual({ kind: 'index', locs: ['https://a.example/0.xml'] });
    expect(parseSitemap('<urlset xmlns="x"><url><loc>https://a.example/?a=1&amp;b=2</loc></url></urlset>')).toEqual({ kind: 'urlset', locs: ['https://a.example/?a=1&b=2'] });
  });
});

describe("Google's states", () => {
  test('in plain words, an unknown one as Google words it', () => {
    expect(plainState('Crawled - currently not indexed')).toBe('Google read it and chose not to show it yet');
    expect(plainState('Some new state')).toBe('Some new state');
    expect(plainState(null)).toBe('Google gave no status');
  });

  test('the counts', () => {
    const r = indexRecord({ week: 'w', takenAt: 'd', property: 'p', sitemaps: [], errors: [], capped: null, pages: [{ url: 'b', verdict: 'PASS' }, { url: 'a', verdict: 'NEUTRAL', coverageState: 'URL is unknown to Google' }] });
    expect(r.counts).toEqual({ pages: 2, indexed: 1, notIndexed: 1 });
    expect(r.pages[0]).toMatchObject({ url: 'a', plain: 'Google has never seen it' });
  });
});

describe('run against the fixture', () => {
  test('follows robots.txt to the sitemap index and inspects every page, once a week', () => {
    const { dir, env, ctx } = makeProject();
    const r = run(['index-status'], { cwd: dir, env });
    expect(r.stderr).toBe('');
    expect(r.stdout.trim().split('\n')).toEqual(['AI crawlers: may read the site', 'index status 2026-W51: 4 of 6 pages in Google']);
    const access = JSON.parse(readFileSync(join(ctx.historyDir, '2026-W51', 'access.json'), 'utf8'));
    expect(access).toMatchObject({ robotsFrom: 'the live site', robots: true, routes: ['/'], warnings: [] });
    expect(access.crawlers.find((c) => c.token === 'OAI-SearchBot')).toEqual({ token: 'OAI-SearchBot', kind: 'search', maker: 'OpenAI', own: false, barred: [], signals: { search: 'yes', 'ai-train': 'no' } });
    const rec = JSON.parse(readFileSync(join(ctx.historyDir, '2026-W51', 'index.json'), 'utf8'));
    expect(rec.sitemaps).toEqual(['https://wordbill.example/sitemap-index.xml']);
    expect(rec.pages.filter((p) => p.verdict !== 'PASS').map((p) => p.url)).toEqual(['https://wordbill.example/about', 'https://wordbill.example/blog/minimum-fees']);
    expect(run(['index-status'], { cwd: dir, env }).stdout.trim()).toBe('index status: already taken in 2026-W51');
  });

  test("reads a briefed page as served for what its brief asked whoever builds the site for", () => {
    const { dir, env, ctx } = makeProject();
    const brief = JSON.parse(readFileSync(join(FIXTURE, 'brief.json'), 'utf8'));
    expect(run(['brief', 'write'], { cwd: dir, env, input: JSON.stringify({ ...brief, route: '/blog/minimum-fees', title: 'Minimum fees for small jobs' }) }).status).toBe(0);
    expect(run(['index-status'], { cwd: dir, env }).stdout).toContain('AI crawlers: 2 warning(s)');
    const access = JSON.parse(readFileSync(join(ctx.historyDir, '2026-W51', 'access.json'), 'utf8'));
    expect(access.pages.find((p) => p.route === '/blog/minimum-fees')).toMatchObject({ read: true, canonical: null, elsewhere: false, lacks: ['the Article structured data'] });
    expect(access.warnings).toContain('/blog/minimum-fees lacks what its brief asked whoever builds the site for: the Article structured data.');
  });
});
