/**
 * places: the ranking and the picks' checks (pure), then the tool in the fixture.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, describe, expect, test } from 'vitest';

import { cleanup, makeProject, run } from '../../tests/helpers.mjs';
import { checkPicks, kindOf, rankPlaces } from './placesLib.mjs';

afterAll(cleanup);

const PLATFORMS = { thread: ['forum.example'], listing: ['tools.example'], never: ['wiki.example'] };

const answer = (assistant, questionId, urls) => ({ assistant, questionId, citations: urls.map((u) => (Array.isArray(u) ? { url: u[0], domain: u[1], title: u[1] } : { url: u, title: 'T', domain: new URL(u).hostname.replace(/^www\./, '') })) });
const result = (assistant, question, mentioned = false, cited = false) => ({ assistant, question, mentioned, cited });

describe('the pure half', () => {
  test('a kind from the table of platforms, subdomains included', () => {
    expect(kindOf('forum.example', PLATFORMS)).toBe('thread');
    expect(kindOf('fr.tools.example', PLATFORMS)).toBe('listing');
    expect(kindOf('en.wiki.example', PLATFORMS)).toBe('never');
    expect(kindOf('blog.example', PLATFORMS)).toBe('unknown');
  });

  test('only answers that neither name nor cite the product count; own, competitor and never sites are left out', () => {
    const weeks = [
      {
        week: '2026-W50',
        ai: { results: [result('chatgpt', 'q01'), result('claude', 'q01'), result('gemini', 'q01', true), result('perplexity', 'q02')] },
        answers: [
          answer('chatgpt', 'q01', ['https://www.forum.example/t/1/?utm_source=x', 'https://wordbill.example/', 'https://ledgerly.example/', 'https://en.wiki.example/Invoice']),
          answer('claude', 'q01', ['https://forum.example/t/1', 'https://blog.example/best']),
          answer('gemini', 'q01', ['https://forum.example/t/1']),
          answer('perplexity', 'q02', [['https://redirect.example/abc', 'tools.example']]),
        ],
      },
    ];
    const places = rankPlaces({ weeks, questions: [{ id: 'q01', text: 'Best tool?' }], ownDomains: ['wordbill.example'], competitorDomains: ['ledgerly.example'], platforms: PLATFORMS });
    expect(places.map((p) => [p.key, p.kind, p.assistants, p.answers])).toEqual([
      ['forum.example/t/1', 'thread', ['chatgpt', 'claude'], 2],
      ['blog.example/best', 'unknown', ['claude'], 1],
      ['site:tools.example', 'listing', ['perplexity'], 1],
    ]);
    expect(places[0]).toMatchObject({ url: 'https://www.forum.example/t/1/?utm_source=x', questions: [{ id: 'q01', text: 'Best tool?' }], weeks: ['2026-W50'], drafts: [], siteBusyUntil: null });
    expect(places[2].url).toBeNull();
    expect(checkPicks([{ url: 'https://tools.example/category/invoicing', kind: 'listing', evidence: 'Perplexity cites the site' }], { max: 3, places })).toEqual([]);
  });

  test('drafts and a site that had one lately', () => {
    const weeks = [{ week: '2026-W50', ai: { results: [result('claude', 'q01')] }, answers: [answer('claude', 'q01', ['https://forum.example/t/1', 'https://forum.example/t/2'])] }];
    const mentions = [{ slug: 'reply-forum-1', kind: 'reply', status: 'drafted', written: '2026-12-10', place: { url: 'https://forum.example/t/1', key: 'forum.example/t/1' } }];
    const places = rankPlaces({ weeks, mentions, platforms: PLATFORMS, today: '2026-12-17', siteDays: 30 });
    expect(places.find((p) => p.key === 'forum.example/t/1')).toMatchObject({ drafts: [{ slug: 'reply-forum-1', kind: 'reply', status: 'drafted' }], siteBusyUntil: '2027-01-09' });
    expect(checkPicks([{ url: 'https://forum.example/t/2', kind: 'reply', evidence: 'x' }], { max: 3, places })).toEqual(['pick 1: forum.example had a draft lately; it takes another from 2027-01-09']);
    expect(checkPicks([{ url: 'https://forum.example/t/9', kind: 'post', evidence: '' }], { max: 0, places })).toEqual([
      '1 picks; a week drafts at most 0',
      'pick 1: https://forum.example/t/9 is not among the places the answers cite',
      'pick 1: the kind "post" is none of listing, reply, pitch, review-request',
      'pick 1: no evidence',
    ]);
  });
});

describe('run in the fixture', () => {
  test('the places the week cites, the picks reach the report, and a place set aside is gone', () => {
    const { dir, env } = makeProject();
    for (const t of ['search-data', 'index-status', 'ai-check']) run([t], { cwd: dir, env });
    const p = JSON.parse(run(['places'], { cwd: dir, env }).stdout);
    expect(p.fromWeeks).toEqual(['2026-W51']);
    expect(p.cap).toEqual({ max: 3, writtenThisWeek: 0, siteDays: 30 });
    expect(p.places.slice(0, 2).map((x) => x.key)).toEqual(['translatorsforum.example/t/minimum-fees', 'translatorsforum.example/t/word-count-proof']);
    expect(p.places[0]).toMatchObject({ assistants: ['chatgpt', 'claude'], kind: 'unknown', questions: [{ id: 'q02' }] });
    expect(p.places.some((x) => x.domain === 'ledgerly.example' || x.domain === 'wordbill.example')).toBe(false);

    const pick = { url: 'https://translatorsforum.example/t/minimum-fees', kind: 'reply', evidence: 'ChatGPT and Claude cite this thread for the minimum-fee question without naming Wordbill' };
    expect(run(['places', 'save'], { cwd: dir, env, input: JSON.stringify([pick]) }).stdout.trim()).toBe('saved 1 place(s) worth a mention for 2026-W51');
    const r = JSON.parse(run(['report', '--json'], { cwd: dir, env }).stdout);
    const md = readFileSync(r.path, 'utf8');
    expect(md).toContain('## Mentions on other sites');
    expect(md).toContain(`| ${pick.url} | reply | ${pick.evidence} |`);

    expect(run(['places', 'skip', 'https://translatorsforum.example/t/word-count-proof', '--why', 'the forum forbids makers posting'], { cwd: dir, env }).stdout.trim()).toBe('set aside translatorsforum.example/t/word-count-proof');
    const after = JSON.parse(run(['places'], { cwd: dir, env }).stdout);
    expect(after.places.map((x) => x.key)).not.toContain('translatorsforum.example/t/word-count-proof');
    expect(JSON.parse(readFileSync(join(dir, '.discovery-harness', 'mentions', 'skipped.json'), 'utf8'))[0]).toMatchObject({ why: 'the forum forbids makers posting', on: '2026-12-17' });
  });

  test('picks not among the places are refused', () => {
    const { dir, env } = makeProject();
    run(['ai-check'], { cwd: dir, env });
    const r = run(['places', 'save'], { cwd: dir, env, input: JSON.stringify([{ url: 'https://elsewhere.example/', kind: 'reply', evidence: 'x' }]) });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('is not among the places the answers cite');
  });
});
