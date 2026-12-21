/**
 * The shared library's pure parts: weeks, the key file, the question set, the replay,
 * the API parsers, the product record, and the settings' schema.
 */
import { createVerify, generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, test } from 'vitest';

import { FIXTURE, PLUGIN_ROOT } from '../tests/helpers.mjs';
import { BUILD, PARSE, domainOf } from './apis/assistants.mjs';
import { analyticsBody, parseInspection, parseRows, propertyUrl, signedAssertion } from './apis/searchConsole.mjs';
import { checkSettingsValue, loadSchema } from './config.mjs';
import { marketOf, buyersIn, productName, readRecord, sections } from './records.mjs';
import { keysTemplate, parseKeys, withKeys } from './keys.mjs';
import { findRecording, loadRecordings } from './net.mjs';
import { checkQuestions, formatQuestions, nextSet, parseQuestions } from './questions.mjs';
import { lastFinalSearchWeek, shiftWeek, weekOf, weekRange, weeksBetween } from './weeks.mjs';

describe('ISO weeks', () => {
  test('a date falls in its ISO week, across a year end', () => {
    expect(weekOf('2026-12-17')).toBe('2026-W51');
    expect(weekOf('2026-12-14')).toBe('2026-W51');
    expect(weekOf('2026-12-13')).toBe('2026-W50');
    expect(weekOf('2027-01-01')).toBe('2026-W53');
    expect(weekOf('2027-01-04')).toBe('2027-W01');
  });

  test("a week's range and its neighbours", () => {
    expect(weekRange('2026-W50')).toEqual({ start: '2026-12-07', end: '2026-12-13' });
    expect(shiftWeek('2026-W53', 1)).toBe('2027-W01');
    expect(weeksBetween('2026-W52', '2027-W01')).toEqual(['2026-W52', '2026-W53', '2027-W01']);
  });

  test('the newest final search week waits for the lag', () => {
    expect(lastFinalSearchWeek('2026-12-17', 3)).toBe('2026-W50'); // ended Sunday the 13th, four days back
    expect(lastFinalSearchWeek('2026-12-16', 3)).toBe('2026-W50'); // three days back: final
    expect(lastFinalSearchWeek('2026-12-15', 3)).toBe('2026-W49'); // two days back: not yet
  });
});

describe('the key file', () => {
  test('lines, comments, quotes and empty values', () => {
    expect(parseKeys('# c\nOPENAI_API_KEY=sk-1\nexport GEMINI_API_KEY="g 2"\nPERPLEXITY_API_KEY=\nANTHROPIC_API_KEY=a # note\n')).toEqual({ OPENAI_API_KEY: 'sk-1', GEMINI_API_KEY: 'g 2', ANTHROPIC_API_KEY: 'a' });
  });

  test('the environment wins over the file, and the file fills the rest', () => {
    const { env, from } = withKeys({ OPENAI_API_KEY: 'env' }, '/state', () => 'OPENAI_API_KEY=file\nGEMINI_API_KEY=g\nBUFFER_API_KEY=b\n');
    expect(env.OPENAI_API_KEY).toBe('env');
    expect(env.GEMINI_API_KEY).toBe('g');
    expect(env.BUFFER_API_KEY).toBe('b');
    expect(from).toEqual({ OPENAI_API_KEY: 'environment', GEMINI_API_KEY: 'keys file', BUFFER_API_KEY: 'keys file' });
  });

  test('the template names every key and fills none', () => {
    const t = keysTemplate();
    for (const k of ['OPENAI_API_KEY', 'PERPLEXITY_API_KEY', 'ANTHROPIC_API_KEY', 'GEMINI_API_KEY', 'BUFFER_API_KEY']) expect(t).toMatch(new RegExp(`^${k}=$`, 'm'));
    expect(parseKeys(t)).toEqual({});
  });
});

describe('the question set', () => {
  const names = ['Wordbill', 'wordbill.example'];
  const limits = { names, min: 2, max: 10 };

  test('parses the fixture and passes the check', () => {
    const set = parseQuestions(readFileSync(join(FIXTURE, 'project', 'discovery', 'questions.md'), 'utf8'));
    expect(set.version).toBe(1);
    expect(set.questions).toHaveLength(6);
    expect(set.questions[5]).toEqual({ id: 'q06', kind: 'brand', text: 'Is Wordbill good for billing translation agencies?' });
    expect(checkQuestions(set, limits)).toEqual([]);
  });

  test('only a brand question names the product', () => {
    const set = { version: 1, questions: [
      { id: 'q01', kind: 'category', text: 'Is Wordbill the best invoicing tool?' },
      { id: 'q02', kind: 'brand', text: 'Is the best invoicing tool any good?' },
      { id: 'q02', kind: 'other', text: 'x' },
    ] };
    expect(checkQuestions(set, limits)).toEqual([
      'q01: only a brand or fact question names the product; this one would tell the assistant the answer',
      'q02: a brand question names the product',
      'q02: the id is used twice',
      'q02: unknown kind "other" (problem, category, alternative, comparison, brand, fact)',
    ]);
    expect(checkQuestions({ version: 1, questions: [{ id: 'q01', kind: 'fact', text: 'How much does the tool cost?' }] }, limits)).toContain('q01: a fact question names the product');
    expect(checkQuestions({ version: 1, questions: [{ id: 'q01', kind: 'fact', text: 'How much does Wordbill cost?' }] }, limits).filter((e) => e.startsWith('q01'))).toEqual([]);
  });

  test('ids stay with their question, a dropped id is retired and never reused', () => {
    const v1 = nextSet(null, [{ kind: 'problem', text: 'A?' }, { kind: 'category', text: 'B?' }, { kind: 'problem', text: 'C?' }]);
    expect(v1.version).toBe(1);
    expect(v1.questions.map((q) => q.id)).toEqual(['q01', 'q02', 'q03']);
    const v2 = nextSet(v1, [{ kind: 'category', text: 'b?' }, { kind: 'problem', text: 'D?' }, { kind: 'problem', text: 'A?' }]);
    expect(v2.version).toBe(2);
    expect(v2.questions.map((q) => q.id)).toEqual(['q02', 'q04', 'q01']);
    expect(v2.retired).toEqual(['q03']);
    const text = formatQuestions({ product: 'Wordbill', confirmed: '2026-12-18', ...v2 });
    const back = parseQuestions(text);
    expect(back.retired).toEqual(['q03']);
    const v3 = nextSet(back, [{ kind: 'problem', text: 'E?' }]);
    expect(v3.questions[0].id).toBe('q05');
    expect(nextSet(back, back.questions).changed).toBe(false);
  });

  test('a pipe in a question survives the table', () => {
    const text = formatQuestions({ product: 'P', version: 1, confirmed: '2026-12-18', questions: [{ id: 'q01', kind: 'problem', text: 'A | B?' }] });
    expect(parseQuestions(text).questions[0].text).toBe('A | B?');
  });
});

describe('the replay', () => {
  const recs = [
    { match: { method: 'POST', url: 'https://a.example/x', body: '"q":"one"' }, body: 1 },
    { match: { method: 'POST', url: 'https://a.example/*' }, body: 2 },
    { match: { url: 'https://a.example/get' }, body: 3 },
  ];
  test('method, url (exact or prefix) and body substring', () => {
    expect(findRecording(recs, { method: 'POST', url: 'https://a.example/x', body: '{"q":"one"}' }).body).toBe(1);
    expect(findRecording(recs, { method: 'POST', url: 'https://a.example/x', body: '{"q":"two"}' }).body).toBe(2);
    expect(findRecording(recs, { method: 'GET', url: 'https://a.example/get' }).body).toBe(3);
    expect(findRecording(recs, { method: 'GET', url: 'https://b.example/' })).toBeNull();
  });

  test("the fixture's recordings load, every domain invented but the APIs' and the networks' own", () => {
    const all = loadRecordings(join(FIXTURE, 'recordings'));
    expect(all.length).toBeGreaterThan(50);
    const hosts = new Set(JSON.stringify(all).match(/https?:\/\/[a-z0-9.-]+/g).map((u) => new URL(u).hostname));
    const apis = ['oauth2.googleapis.com', 'www.googleapis.com', 'searchconsole.googleapis.com', 'search.google.com', 'api.openai.com', 'api.perplexity.ai', 'api.anthropic.com', 'generativelanguage.googleapis.com', 'vertexaisearch.cloud.google.com', 'status.search.google.com', 'www.sitemaps.org', 'www.w3.org', 'api.buffer.com', 'www.linkedin.com', 'x.com'];
    for (const h of hosts) expect(apis.includes(h) || h.endsWith('.example')).toBe(true);
  });
});

describe('Search Console', () => {
  test('rows by dimension, the request body, the property URL', () => {
    expect(parseRows({ rows: [{ keys: ['a'], clicks: 1, impressions: 10, ctr: 0.1, position: 3 }] }, ['query'])).toEqual([{ query: 'a', clicks: 1, impressions: 10, ctr: 0.1, position: 3 }]);
    expect(parseRows({}, ['query'])).toEqual([]);
    expect(JSON.stringify(analyticsBody({ startDate: '2026-12-07', endDate: '2026-12-13', dimensions: ['date'], rowLimit: 10 }))).toContain('"startDate":"2026-12-07","endDate":"2026-12-13","dimensions":["date"]');
    expect(JSON.stringify(analyticsBody({ startDate: '2026-12-07', endDate: '2026-12-13', dimensions: ['page'], rowLimit: 10, scope: 'generativeAi' }))).toContain('"endDate":"2026-12-13","scope":"generativeAi","dimensions":["page"]');
    expect(analyticsBody({ startDate: 'a', endDate: 'b', dimensions: [], rowLimit: 1 })).not.toHaveProperty('scope');
    expect(propertyUrl('sc-domain:wordbill.example')).toBe('https://wordbill.example/');
    expect(propertyUrl('https://wordbill.example/')).toBe('https://wordbill.example/');
  });

  test('an inspection in plain fields', () => {
    expect(parseInspection({ inspectionResult: { indexStatusResult: { verdict: 'NEUTRAL', coverageState: 'Crawled - currently not indexed' } } })).toMatchObject({ verdict: 'NEUTRAL', coverageState: 'Crawled - currently not indexed', googleCanonical: null });
  });

  test('the signed assertion verifies with the key', () => {
    const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const jwt = signedAssertion({ client_email: 'a@b.example', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }, 1000);
    const [h, c, s] = jwt.split('.');
    expect(JSON.parse(Buffer.from(c, 'base64url'))).toMatchObject({ iss: 'a@b.example', iat: 1000, exp: 4600 });
    const v = createVerify('RSA-SHA256');
    v.update(`${h}.${c}`);
    expect(v.verify(publicKey, Buffer.from(s, 'base64url'))).toBe(true);
  });
});

describe('the assistants', () => {
  const recs = loadRecordings(join(FIXTURE, 'recordings'));
  const q = "What's the best invoicing software for freelance translators?";
  const answer = (name) => {
    const req = BUILD[name](q, { model: 'm', key: 'k' });
    return PARSE[name](findRecording(recs, { ...req, body: JSON.stringify(req.body) }).body);
  };

  test("the buyers' country reaches each web search that takes one", () => {
    const o = { model: 'm', key: 'k', country: 'CZ' };
    expect(BUILD.chatgpt(q, o).body.tools[0].user_location).toEqual({ type: 'approximate', country: 'CZ' });
    expect(BUILD.claude(q, o).body.tools[0].user_location).toEqual({ type: 'approximate', country: 'CZ' });
    expect(BUILD.perplexity(q, o).body.web_search_options).toEqual({ user_location: { country: 'CZ' } });
    expect(JSON.stringify(BUILD.gemini(q, o).body)).not.toContain('CZ');
    expect(BUILD.chatgpt(q, { model: 'm', key: 'k' }).body.tools[0]).not.toHaveProperty('user_location');
  });

  test('each request carries the question and turns web search on', () => {
    expect(BUILD.chatgpt(q, { model: 'm', key: 'k' }).body.tools).toEqual([{ type: 'web_search' }]);
    expect(BUILD.claude(q, { model: 'm', key: 'k' }).body.tools[0]).toMatchObject({ type: 'web_search_20250305', name: 'web_search' });
    expect(BUILD.gemini(q, { model: 'gemini-x', key: 'k' }).url).toContain('/models/gemini-x:generateContent');
    expect(BUILD.perplexity(q, { model: 'sonar', key: 'k' }).body.messages[0].content).toBe(q);
  });

  test('every answer parses to text and its cited sources', () => {
    expect(answer('chatgpt').citations.map((c) => c.domain)).toEqual(['ledgerly.example', 'wordbill.example', 'translatorsforum.example', 'quillbill.example']);
    expect(answer('perplexity').citations.map((c) => c.domain)).toEqual(['ledgerly.example', 'invoicing-reviews.example', 'translatorsforum.example']);
    expect(answer('claude').text).toMatch(/^For per-word billing, Wordbill/);
    expect(answer('claude').citations.map((c) => c.domain)).toEqual(['wordbill.example', 'ledgerly.example']);
  });

  test('the web searches an assistant ran are kept, each once; Perplexity reports none', () => {
    for (const a of ['chatgpt', 'claude', 'gemini']) expect(answer(a).searches, a).toEqual([q]);
    expect(answer('perplexity').searches).toEqual([]);
    const calls = { output: [
      { type: 'web_search_call', action: { type: 'search', query: 'Wordbill  price', queries: ['wordbill price', 'wordbill minimum fee'] } },
      { type: 'web_search_call', action: { type: 'open_page', url: 'https://wordbill.example/' } },
      { type: 'message', content: [{ type: 'output_text', text: 'x', annotations: [] }] },
    ] };
    expect(PARSE.chatgpt(calls).searches).toEqual(['Wordbill price', 'wordbill minimum fee']);
    expect(PARSE.claude({ content: [{ type: 'server_tool_use', name: 'web_search', input: {} }, { type: 'text', text: 'x' }] }).searches).toEqual([]);
    expect(PARSE.gemini({ candidates: [{ content: { parts: [{ text: 'x' }] } }] }).searches).toEqual([]);
  });

  test("Gemini's redirect links take the cited site from their title", () => {
    expect(answer('gemini').citations.map((c) => c.domain)).toEqual(['ledgerly.example', 'invoicing-reviews.example']);
    expect(domainOf('https://www.Wordbill.example/x')).toBe('wordbill.example');
    expect(domainOf('not a url')).toBeNull();
  });
});

describe('the product record', () => {
  test('the product name, the sections and the buyers', () => {
    expect(productName('# What Wordbill does — the product\n')).toBe('Wordbill');
    expect(productName('# Facts')).toBeNull();
    expect(sections('# T\n\n## A — note\n\nx\n\n## B\ny\n')).toEqual({ A: 'x', B: 'y' });
    const r = readRecord(join(FIXTURE, 'project', 'discovery', 'product.md'));
    expect(r.product).toBe('Wordbill');
    expect(Object.keys(r.facts)).toEqual(['In one paragraph', 'What it does', 'What it never does', 'Who buys it']);
    expect(r.buyers).toEqual([{ name: 'The freelance translator', market: 'us', text: expect.stringContaining('Market: us.') }]);
    expect(readRecord(join(FIXTURE, 'nothing-here.md'))).toEqual({ product: null, facts: null, buyers: null });
  });

  test('buyers under a heading of their own, each with its market', () => {
    const text = '# Buyers\n\nIntro.\n\n## Cards\n\n### Solo translator\n- **Market:** cz.\n- Who: …\n\n### Agency owner\n- **Market:** sk.\n';
    expect(buyersIn(text).map((c) => [c.name, c.market])).toEqual([['Solo translator', 'cz'], ['Agency owner', 'sk']]);
    expect(buyersIn('## A\n\nno market here\n').map((c) => c.name)).toEqual(['A']);
    expect(marketOf('Market: US.')).toBe('us');
  });
});

describe('the settings schema', () => {
  const schema = loadSchema(PLUGIN_ROOT);
  const fixture = JSON.parse(readFileSync(join(FIXTURE, 'project', 'discovery-harness.json'), 'utf8'));

  test('a site that is not live yet is valid: no address, no property, no market', () => {
    expect(checkSettingsValue({ ...fixture, siteUrl: null, searchConsole: { property: null }, market: null }, schema)).toEqual([]);
  });

  test('the fixture is valid and sets every key', () => {
    expect(checkSettingsValue(fixture, schema)).toEqual([]);
    for (const key of Object.keys(schema.properties).filter((k) => k !== '$schema')) expect(fixture).toHaveProperty(key);
  });

  test('wrong values are named by their path', () => {
    expect(checkSettingsValue({ ...fixture, assistants: ['bard'], siteUrl: 'wordbill.example' }, schema)).toEqual([
      'siteUrl: "wordbill.example" does not match ^https?://[^/\\s]+/?$',
      'assistants[0]: must be one of "chatgpt", "perplexity", "claude", "gemini", got "bard"',
    ]);
  });
});
