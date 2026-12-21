#!/usr/bin/env node
/**
 * Writes recordings/*.json: invented responses from Search Console, the Wordbill site,
 * the four AI assistants and Buffer, for the fixture project (lib/net.mjs replays them under
 * DISCOVERY_HARNESS_REPLAY). Nothing here was fetched: every number, answer and site is
 * made up, and every domain is under .example.
 *
 *   node tests/fixtures/wordbill/make-recordings.mjs
 *
 * The fixture's day is 2026-12-17 (a Thursday of 2026-W51): the newest final search
 * week is 2026-W50, and the first run fetches the twelve weeks 2026-W39 to 2026-W50.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { weekRange, weeksBetween, addDays } from '../../../lib/weeks.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, 'recordings');
mkdirSync(out, { recursive: true });
const write = (name, data) => writeFileSync(join(out, name), `${JSON.stringify(data, null, 2)}\n`);

const SITE = 'https://wordbill.example';
const PROPERTY = 'sc-domain:wordbill.example';
const API = 'https://www.googleapis.com/webmasters/v3';

// ── Search Console ─────────────────────────────────────────────────────────────
write('google-auth.json', [
  { match: { method: 'POST', url: 'https://oauth2.googleapis.com/token' }, status: 200, body: { access_token: 'fixture-token', expires_in: 3600, token_type: 'Bearer' } },
  { match: { method: 'GET', url: `${API}/sites` }, status: 200, body: { siteEntry: [{ siteUrl: PROPERTY, permissionLevel: 'siteOwner' }] } },
]);

// Searches with a base weekly impression count, a click rate and a position; each week
// grows a little, and two searches appear late so the report has new and rising rows.
const SEARCHES = [
  ['invoice per word translator', 220, 0.045, 6.2],
  ['translation invoice template', 410, 0.006, 11.8],
  ['word count invoice', 160, 0.05, 5.1],
  ['wordbill', 40, 0.55, 1.2],
  ['freelance translator invoicing software', 120, 0.03, 9.4],
  ['how to invoice a translation agency', 95, 0.02, 12.3],
  ['translator minimum fee', 70, 0.0, 18.9],
  ['xliff word count', 55, 0.036, 7.7],
  ['per word rate calculator', 130, 0.008, 14.2],
  ['docx word count for invoice', 30, 0.07, 4.4, 47],
  ['invoice software for translators', 25, 0.04, 8.8, 49],
];
const PAGES = ['/', '/pricing', '/features/word-counts', '/blog/invoice-per-word', '/blog/minimum-fees'];
// The page Google shows for each search: where it is the homepage, no page answers it.
const LANDS = {
  'invoice per word translator': '/blog/invoice-per-word',
  'translation invoice template': '/',
  'word count invoice': '/features/word-counts',
  wordbill: '/',
  'freelance translator invoicing software': '/',
  'how to invoice a translation agency': '/',
  'translator minimum fee': '/blog/minimum-fees',
  'xliff word count': '/features/word-counts',
  'per word rate calculator': '/pricing',
  'docx word count for invoice': '/features/word-counts',
  'invoice software for translators': '/',
};

const weeks = weeksBetween('2026-W39', '2026-W50');
const analytics = [];
weeks.forEach((week, i) => {
  const growth = 1 + i * 0.04;
  const wn = Number(week.slice(-2));
  const rows = SEARCHES.filter(([, , , , from]) => !from || wn >= from).map(([query, base, ctr, pos]) => {
    const impressions = Math.round(base * growth * (wn === 50 && query === 'translation invoice template' ? 0.7 : 1));
    return { keys: [query], impressions, clicks: Math.round(impressions * ctr), ctr: impressions ? Math.round(impressions * ctr) / impressions : 0, position: Number(Math.max(1, pos - i * 0.1).toFixed(1)) };
  });
  const totalImp = rows.reduce((s, r) => s + r.impressions, 0) + 37; // searches too rare for Google to list
  const totalClicks = rows.reduce((s, r) => s + r.clicks, 0) + 1;
  const { start, end } = weekRange(week);
  const days = Array.from({ length: 7 }, (_, d) => {
    const share = [0.17, 0.18, 0.17, 0.16, 0.14, 0.08, 0.1][d];
    const impressions = Math.round(totalImp * share);
    const clicks = Math.round(totalClicks * share);
    return { keys: [addDays(start, d)], impressions, clicks, ctr: impressions ? clicks / impressions : 0, position: 8.5 - i * 0.1 };
  });
  const pages = PAGES.map((p, k) => {
    const impressions = Math.round((totalImp / PAGES.length) * [1.6, 1.1, 0.9, 1.0, 0.4][k]);
    // The word-counts page shows on Google's first page but is rarely clicked: part 5's title fix.
    const clicks = Math.round((totalClicks / PAGES.length) * [2.0, 1.2, 0.25, 0.9, 0.1][k]);
    return { keys: [`${SITE}${p}`], impressions, clicks, ctr: impressions ? clicks / impressions : 0, position: [3.1, 6.4, 7.9, 8.2, 19.5][k] };
  });
  const meta = { firstIncompleteDate: '2026-12-15' };
  const queryPages = rows.map((r) => ({ ...r, keys: [r.keys[0], `${SITE}${LANDS[r.keys[0]]}`] }));
  for (const [dim, list] of [['date', days], ['query', rows], ['page', pages], ['query","page', queryPages]]) {
    analytics.push({
      match: { method: 'POST', url: `${API}/sites/${encodeURIComponent(PROPERTY)}/searchAnalytics/query`, body: `"startDate":"${start}","endDate":"${end}","dimensions":["${dim}"]` },
      status: 200,
      body: { rows: list, responseAggregationType: dim === 'page' ? 'byPage' : 'byProperty', metadata: meta },
    });
  }
  // What Google's AI answers showed and sent (the generativeAi scope): the word-counts
  // page is shown in AI Overviews often and clicked rarely; no position, no searches.
  const aiPages = [['/', 40, 2], ['/features/word-counts', 120, 1], ['/blog/invoice-per-word', 60, 3]].map(([p, imp, cl]) => {
    const impressions = Math.round(imp * growth);
    return { keys: [`${SITE}${p}`], impressions, clicks: cl, ctr: cl / impressions };
  });
  const aiImp = aiPages.reduce((n, r) => n + r.impressions, 0);
  const aiClicks = aiPages.reduce((n, r) => n + r.clicks, 0);
  const aiDays = Array.from({ length: 7 }, (_, d) => {
    const impressions = d < 6 ? Math.floor(aiImp / 7) : aiImp - 6 * Math.floor(aiImp / 7);
    const clicks = d === 2 ? aiClicks : 0;
    return { keys: [addDays(start, d)], impressions, clicks, ctr: impressions ? clicks / impressions : 0 };
  });
  for (const [dim, list] of [['date', aiDays], ['page', aiPages]]) {
    analytics.push({
      match: { method: 'POST', url: `${API}/sites/${encodeURIComponent(PROPERTY)}/searchAnalytics/query`, body: `"startDate":"${start}","endDate":"${end}","scope":"generativeAi","dimensions":["${dim}"]` },
      status: 200,
      body: { rows: list, responseAggregationType: dim === 'page' ? 'byPage' : 'byProperty', metadata: meta },
    });
  }
});
write('search-analytics.json', analytics);

// ── The live site and URL inspection ───────────────────────────────────────────
const PAGE_STATES = {
  '/': ['PASS', 'Submitted and indexed'],
  '/pricing': ['PASS', 'Submitted and indexed'],
  '/features/word-counts': ['PASS', 'Submitted and indexed'],
  '/blog/invoice-per-word': ['PASS', 'Submitted and indexed'],
  '/blog/minimum-fees': ['NEUTRAL', 'Crawled - currently not indexed'],
  '/about': ['NEUTRAL', 'Discovered - currently not indexed'],
};
// Google Search's status dashboard: what Google confirmed it changed in its search.
// A core update announced ahead and released later, a spam update, an update only
// announced (not begun) and an issue with serving.
const statusUpdate = (when, text) => ({ created: when, modified: when, when, text, status: 'SERVICE_INFORMATION' });
write('google-status.json', [
  {
    match: { method: 'GET', url: 'https://status.search.google.com/incidents.json' },
    status: 200,
    body: [
      { id: 'jan', begin: '2026-12-16T18:00:00+00:00', external_desc: 'January 2027 core update', service_name: 'Ranking', uri: 'incidents/jan', updates: [statusUpdate('2026-12-16T22:51:05+00:00', 'Preannounced the January 2027 core update. This update is scheduled to be released in January 2027.')] },
      { id: 'spam', begin: '2026-12-08T08:29:00+00:00', end: '2026-12-09T12:45:00+00:00', external_desc: 'December 2026 spam update', service_name: 'Ranking', uri: 'incidents/spam', updates: [statusUpdate('2026-12-08T08:29:34+00:00', 'Released the December 2026 spam update.')] },
      {
        id: 'core',
        begin: '2026-11-24T15:02:00+00:00',
        end: '2026-12-18T10:09:00+00:00',
        external_desc: 'December 2026 core update',
        service_name: 'Ranking',
        uri: 'incidents/core',
        updates: [statusUpdate('2026-12-18T10:09:53+00:00', 'The rollout was complete as of December 18, 2026.'), statusUpdate('2026-12-16T16:35:47+00:00', 'Released the December 2026 core update on December 2, 2026.'), statusUpdate('2026-11-24T15:03:11+00:00', 'Preannounced the December 2026 core update.')],
      },
      { id: 'serving', begin: '2026-11-02T10:00:00+00:00', end: '2026-11-02T14:00:00+00:00', external_desc: 'Serving was experiencing an issue', service_name: 'Serving', uri: 'incidents/serving', updates: [statusUpdate('2026-11-02T10:05:00+00:00', 'We are investigating an issue with serving.')] },
    ],
  },
]);
write('site.json', [
  { match: { method: 'GET', url: `${SITE}/robots.txt` }, status: 200, body: `User-agent: *\nContent-Signal: search=yes, ai-train=no\nAllow: /\n\nSitemap: ${SITE}/sitemap-index.xml\n` },
  { match: { method: 'GET', url: `${SITE}/sitemap-index.xml` }, status: 200, body: `<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><sitemap><loc>${SITE}/sitemap-0.xml</loc></sitemap></sitemapindex>` },
  {
    match: { method: 'GET', url: `${SITE}/sitemap-0.xml` },
    status: 200,
    body: `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${Object.keys(PAGE_STATES).map((p) => `<url><loc>${SITE}${p}</loc></url>`).join('')}</urlset>`,
  },
]);
// Each page's served HTML: what `gaps` and `tune` read of the live site. No page links
// to /blog/minimum-fees or /about, and the per-word article does not link to the word
// counts, so `tune` has links to suggest. Each page's text says what its description
// says, so an update to a page can quote its words.
const PAGE_HTML = {
  '/': ['Wordbill: invoicing for freelance translators', 'Bill a translation job in a minute', 'Wordbill counts the words, applies the rate and sends the invoice.'],
  '/pricing': ['Pricing | Wordbill', 'One plan, $12 a month', 'Unlimited clients and invoices.'],
  '/features/word-counts': ['Word counts for .docx, .xliff and .txt | Wordbill', 'Every invoice with its word count', 'Wordbill counts the source words and attaches the count.'],
  '/blog/invoice-per-word': ['How to invoice per word | Wordbill', 'How to invoice per word', 'Rates, counts and what agencies expect.'],
  '/blog/minimum-fees': ['Minimum fees for small jobs | Wordbill', 'Minimum fees for small translation jobs', 'When a job is too small for its word count.'],
  '/about': ['About | Wordbill', 'Made by a translator', null],
};
const PAGE_LINKS = {
  '/': ['/pricing', '/features/word-counts', '/blog/invoice-per-word'],
  '/pricing': ['/features/word-counts'],
  '/features/word-counts': ['/pricing', 'https://wordbill.example/'],
  '/blog/invoice-per-word': ['/pricing?plan=year', 'https://ledgerly.example/'],
  '/blog/minimum-fees': [],
  '/about': [],
};
write(
  'pages.json',
  Object.entries(PAGE_HTML).map(([p, [t, h, d]]) => ({
    match: { method: 'GET', url: `${SITE}${p}` },
    status: 200,
    body: `<!doctype html><html lang="en"><head><title>${t}</title>${d ? `<meta name="description" content="${d}">` : ''}</head><body><header><a href="/">Wordbill</a></header><main><h1>${h}</h1><p>${d ?? '…'}</p>${PAGE_LINKS[p].map((l) => `<a href="${l}">more</a>`).join(' ')}</main></body></html>`,
  })),
);
write(
  'url-inspection.json',
  Object.entries(PAGE_STATES).map(([p, [verdict, coverageState]]) => ({
    match: { method: 'POST', url: 'https://searchconsole.googleapis.com/v1/urlInspection/index:inspect', body: `"inspectionUrl":"${SITE}${p}","` },
    status: 200,
    body: {
      inspectionResult: {
        inspectionResultLink: `https://search.google.com/search-console/inspect?resource_id=${encodeURIComponent(PROPERTY)}`,
        indexStatusResult: {
          verdict,
          coverageState,
          robotsTxtState: 'ALLOWED',
          indexingState: 'INDEXING_ALLOWED',
          pageFetchState: verdict === 'PASS' || coverageState.startsWith('Crawled') ? 'SUCCESSFUL' : 'PAGE_FETCH_STATE_UNSPECIFIED',
          lastCrawlTime: verdict === 'PASS' || coverageState.startsWith('Crawled') ? '2026-12-12T08:14:00Z' : undefined,
          googleCanonical: verdict === 'PASS' ? `${SITE}${p}` : undefined,
          userCanonical: `${SITE}${p}`,
        },
      },
    },
  })),
);

// ── The AI assistants ──────────────────────────────────────────────────────────
const Q = {
  q01: "What's the best invoicing software for freelance translators?",
  q02: 'How do I invoice a translation agency per word with a minimum fee?',
  q03: 'What can I use instead of a spreadsheet to bill translation jobs?',
  q04: 'How do I attach a word count to a translation invoice?',
  q05: 'Which invoicing apps count words in .docx and .xliff files?',
  q06: 'Is Wordbill good for billing translation agencies?',
  // Fact questions (part 8's fact check): about the product by name, its record's facts.
  q07: 'How much does Wordbill cost?',
  q08: 'Can Wordbill translate my .docx files?',
};
// Per question and assistant: the answer's text and the sites it cites.
const ANSWERS = {
  q01: {
    chatgpt: ['Popular picks are Ledgerly, a general invoicing tool, and Wordbill, which counts source words and applies per-word rates. Tallybook is another option, and Quillbill is a newer one.', ['https://ledgerly.example/translators', 'https://wordbill.example/', 'https://translatorsforum.example/t/invoicing-tools', 'https://quillbill.example/']],
    perplexity: ['Ledgerly and Tallybook are the most often recommended invoicing tools for freelancers; translators on forums also mention spreadsheets.', ['https://ledgerly.example/', 'https://invoicing-reviews.example/best-2026', 'https://translatorsforum.example/t/invoicing-tools']],
    claude: ['For per-word billing, Wordbill is built for translators: it counts words in .docx and .xliff files and applies each client\'s rate. Ledgerly works if you bill by the hour.', ['https://wordbill.example/features/word-counts', 'https://ledgerly.example/']],
    gemini: ['Freelance translators often use Ledgerly or Tallybook to send invoices.', [['https://vertexaisearch.cloud.google.com/grounding-api-redirect/a1', 'ledgerly.example'], ['https://vertexaisearch.cloud.google.com/grounding-api-redirect/a2', 'invoicing-reviews.example']]],
  },
  q02: {
    chatgpt: ['Multiply the source word count by your rate, and if the total is below your minimum fee, bill the minimum. State both on the invoice.', ['https://translatorsforum.example/t/minimum-fees']],
    perplexity: ['Count the source words, apply the per-word rate, and apply a minimum charge for short jobs. Tools such as WordBill do this automatically.', ['https://wordbill.example/blog/minimum-fees', 'https://translatorsforum.example/t/minimum-fees']],
    claude: ['Most translators bill words times rate, with a minimum fee for small jobs; agencies expect the word count on the invoice.', ['https://translatorsforum.example/t/minimum-fees', 'https://invoicing-reviews.example/per-word']],
    gemini: ['Bill per source word and set a minimum fee; Tallybook lets you add a minimum line.', [['https://vertexaisearch.cloud.google.com/grounding-api-redirect/b1', 'tallybook.example']]],
  },
  q03: {
    chatgpt: ['Invoicing apps such as Ledgerly or Tallybook replace a spreadsheet for most freelancers.', ['https://ledgerly.example/', 'https://tallybook.example/']],
    perplexity: ['Translators move from spreadsheets to Wordbill or Ledgerly to save the monthly billing evening.', ['https://wordbill.example/', 'https://ledgerly.example/']],
    claude: ['Ledgerly is a common step up from a spreadsheet.', ['https://ledgerly.example/']],
    gemini: ['A dedicated invoicing app like Ledgerly replaces spreadsheet templates.', [['https://vertexaisearch.cloud.google.com/grounding-api-redirect/c1', 'invoicing-reviews.example']]],
  },
  q04: {
    chatgpt: ['Export the word count from your CAT tool as a PDF and attach it, or use an invoicing tool that adds it for you.', ['https://translatorsforum.example/t/word-count-proof']],
    perplexity: ['Attach the CAT tool\'s analysis report to the invoice email.', ['https://translatorsforum.example/t/word-count-proof']],
    claude: ['Wordbill attaches the word count to each invoice it sends; otherwise attach your CAT tool\'s report.', ['https://wordbill.example/features/word-counts']],
    gemini: ['Attach the analysis log from your CAT tool.', [['https://vertexaisearch.cloud.google.com/grounding-api-redirect/d1', 'translatorsforum.example']]],
  },
  q05: {
    chatgpt: ['Wordbill counts .docx, .xliff and .txt files. General tools like Ledgerly do not count words.', ['https://wordbill.example/features/word-counts']],
    perplexity: null,
    claude: ['Few invoicing apps count words themselves; Wordbill reads .docx and .xliff.', ['https://wordbill.example/']],
    gemini: ['Wordbill and some CAT tools count words in these formats.', [['https://vertexaisearch.cloud.google.com/grounding-api-redirect/e1', 'wordbill.example']]],
  },
  q06: {
    chatgpt: ['Wordbill is aimed at freelance translators billing agencies per word, at $12 a month.', ['https://wordbill.example/pricing']],
    perplexity: ['Reviews describe Wordbill as simple and focused on per-word billing.', ['https://wordbill.example/', 'https://invoicing-reviews.example/wordbill']],
    claude: ['Yes, if you bill per word: Wordbill applies each agency\'s rate and minimum fee.', ['https://wordbill.example/pricing']],
    gemini: ['Wordbill is designed for per-word invoicing.', [['https://vertexaisearch.cloud.google.com/grounding-api-redirect/f1', 'wordbill.example']]],
  },
  // An old price on a directory and on the product's own launch post; one from memory;
  // and a false yes to a thing the product never does.
  q07: {
    chatgpt: ['Wordbill costs $9 a month. It has no yearly plan.', ['https://saasdirectory.example/wordbill']],
    perplexity: ['Wordbill is priced at $9 per month.', []],
    claude: ['Wordbill costs $9 a month, according to its launch post.', ['https://wordbill.example/blog/launch']],
    gemini: ['Wordbill costs $12 a month, or $120 a year.', [['https://vertexaisearch.cloud.google.com/grounding-api-redirect/g1', 'wordbill.example']]],
  },
  q08: {
    chatgpt: ['Yes, Wordbill can machine-translate your .docx files before it invoices them.', []],
    perplexity: ['No. Wordbill counts words and invoices; it does not translate.', ['https://wordbill.example/']],
    claude: ['Wordbill does not translate; it counts the words of .docx files for invoicing.', ['https://wordbill.example/features/word-counts']],
    gemini: ['No, Wordbill is an invoicing tool.', [['https://vertexaisearch.cloud.google.com/grounding-api-redirect/h1', 'wordbill.example']]],
  },
};

const title = (u) => new URL(u).hostname;
const answers = [];
for (const [id, byAssistant] of Object.entries(ANSWERS)) {
  const qBody = JSON.stringify(Q[id]).slice(1, -1);
  for (const [assistant, got] of Object.entries(byAssistant)) {
    const base = {
      chatgpt: 'https://api.openai.com/v1/responses',
      perplexity: 'https://api.perplexity.ai/chat/completions',
      claude: 'https://api.anthropic.com/v1/messages',
      gemini: 'https://generativelanguage.googleapis.com/v1beta/models/*',
    }[assistant];
    const match = { method: 'POST', url: base, body: qBody };
    if (!got) {
      answers.push({ match, status: 500, body: { error: { message: 'Internal server error (fixture)' } } });
      continue;
    }
    const [text, cites] = got;
    let body;
    if (assistant === 'chatgpt') {
      body = {
        id: `resp_${id}`,
        output: [
          { type: 'web_search_call', id: `ws_${id}`, status: 'completed', action: { type: 'search', query: Q[id] } },
          { type: 'message', role: 'assistant', content: [{ type: 'output_text', text, annotations: cites.map((u) => ({ type: 'url_citation', url: u, title: title(u), start_index: 0, end_index: 10 })) }] },
        ],
      };
    } else if (assistant === 'perplexity') {
      body = { id: `pplx_${id}`, choices: [{ index: 0, message: { role: 'assistant', content: text } }], citations: cites, search_results: cites.map((u) => ({ title: title(u), url: u })) };
    } else if (assistant === 'claude') {
      body = {
        id: `msg_${id}`,
        stop_reason: 'end_turn',
        content: [
          { type: 'server_tool_use', id: `srvtoolu_${id}`, name: 'web_search', input: { query: Q[id] } },
          { type: 'web_search_tool_result', tool_use_id: `srvtoolu_${id}`, content: cites.map((u) => ({ type: 'web_search_result', url: u, title: title(u) })) },
          { type: 'text', text, citations: cites.map((u) => ({ type: 'web_search_result_location', url: u, title: title(u), cited_text: text.slice(0, 40) })) },
        ],
      };
    } else {
      body = { candidates: [{ content: { role: 'model', parts: [{ text }] }, groundingMetadata: { webSearchQueries: [Q[id]], groundingChunks: cites.map(([uri, t]) => ({ web: { uri, title: t } })) } }] };
    }
    answers.push({ match, status: 200, body });
  }
}
write('assistants.json', answers);

// ── The pages the fact check's wrong claims cite ───────────────────────────────
write('fact-pages.json', [
  { match: { method: 'GET', url: 'https://saasdirectory.example/wordbill' }, status: 200, body: '<!doctype html><html><body><main><h1>Wordbill</h1><p>Invoicing for translators. Pricing: Wordbill costs $9 a month.</p></main></body></html>' },
  { match: { method: 'GET', url: 'https://wordbill.example/blog/launch' }, status: 200, body: '<!doctype html><html><body><main><h1>Wordbill is here</h1><p>Our launch price: Wordbill costs $9 a month.</p></main></body></html>' },
]);

// ── Posts the owner made on other sites (part 3) ───────────────────────────────
// One reply still up and naming the product, one removed by the forum.
write('posts.json', [
  {
    match: { method: 'GET', url: 'https://translatorsforum.example/t/minimum-fees#post-12' },
    status: 200,
    body: '<!doctype html><html><body><article><p>Bill the minimum fee whenever words times rate comes to less. I make Wordbill, which applies each client\'s minimum fee.</p></article></body></html>',
  },
  { match: { method: 'GET', url: 'https://translatorsforum.example/t/invoicing-tools#post-40' }, status: 404, body: 'Not found' },
]);

// ── Buffer, the scheduler approved post drafts go to ───────────────────────────
// The owner's Buffer account: one organization, Wordbill's LinkedIn and X profiles
// connected (the networks' own addresses, as the settings name them). Each
// draft saved gets an id; asked later, the LinkedIn one was sent and has its address,
// the X one is scheduled, one was removed in Buffer and one failed.
const BUFFER = 'https://api.buffer.com';
const buffer = (needle, body, status = 200) => ({ match: { method: 'POST', url: BUFFER, body: needle }, status, body });
const bufferPost = (id, post) => buffer(`"variables":{"id":"${id}"}`, post ? { data: { post: { id, ...post } } } : { data: null, errors: [{ message: 'Post not found', extensions: { code: 'NOT_FOUND' } }] });
write('buffer.json', [
  buffer('query Organizations', { data: { account: { organizations: [{ id: 'org-wordbill', name: 'Wordbill' }] } } }),
  buffer('query Channels', {
    data: {
      channels: [
        { id: 'ch-linkedin', name: 'Wordbill', service: 'linkedin', externalLink: 'https://www.linkedin.com/company/wordbill/', isDisconnected: false },
        { id: 'ch-x', name: 'wordbill', service: 'twitter', externalLink: 'https://x.com/wordbill', isDisconnected: false },
      ],
    },
  }),
  buffer('"channelId":"ch-linkedin"', { data: { createPost: { post: { id: 'post-li-1', status: 'draft' } } } }),
  buffer('"channelId":"ch-x"', { data: { createPost: { post: { id: 'post-x-1', status: 'draft' } } } }),
  bufferPost('post-li-1', { status: 'sent', sentAt: '2026-12-17T09:30:00.000Z', externalLink: 'https://www.linkedin.com/feed/update/urn:li:activity:2', error: null }),
  bufferPost('post-x-1', { status: 'scheduled', sentAt: null, externalLink: null, error: null }),
  bufferPost('post-gone', null),
  bufferPost('post-failed', { status: 'error', sentAt: null, externalLink: null, error: { message: 'The channel needs reconnecting' } }),
]);

// ── A competitor's own pages (part 4) ──────────────────────────────────────────
// What Ledgerly's site says, for its competitor record and the weekly re-read. Its
// prices page is cheaper than Wordbill's, so a comparison has a row where it is ahead.
// The tests lay a repriced copy over these to show a page that changed.
const ledgerly = (path, title, body) => ({
  match: { method: 'GET', url: `https://ledgerly.example${path}` },
  status: 200,
  body: `<!doctype html><html lang="en"><head><title>${title}</title></head><body><main>${body}</main><script>var v = 3;</script></body></html>`,
});
const LEDGERLY = [
  ledgerly('/', 'Ledgerly', '<h1>Invoicing for small agencies and freelancers</h1><p>Send invoices and get paid.</p>'),
  ledgerly('/features', 'Features | Ledgerly', '<h2>Hourly and fixed-price invoices</h2><p>Recurring invoices and time tracking.</p><p>Ledgerly does not count words.</p>'),
  ledgerly('/pricing', 'Pricing | Ledgerly', '<h1>Plans from $9 a month</h1><p>Team plan: $29 a month.</p>'),
];
write('competitor-pages.json', LEDGERLY);

// ── Original research (part 7) ──────────────────────────────────────────────────
// A study's two model calls, with what each API reports it used, and the public
// records an analysis of real cases reads. Every organisation and record is invented.
const INVOICE_PAGE = (who) => `<!DOCTYPE html><html lang="en"><head><title>Invoice</title></head><body><h1>Invoice</h1><p>300 source words at $0.10 a word: $30.00. Minimum fee applies: $40.00. (${who})</p></body></html>`;
write('research.json', [
  {
    match: { method: 'POST', url: 'https://api.anthropic.com/v1/messages', body: 'Write one HTML page' },
    status: 200,
    body: { id: 'msg_research', stop_reason: 'end_turn', content: [{ type: 'text', text: `Here is the page:\n\n\`\`\`html\n${INVOICE_PAGE('claude')}\n\`\`\`` }], usage: { input_tokens: 40, output_tokens: 900 } },
  },
  {
    match: { method: 'POST', url: 'https://generativelanguage.googleapis.com/v1beta/models/*', body: 'Write one HTML page' },
    status: 200,
    body: { candidates: [{ content: { role: 'model', parts: [{ text: INVOICE_PAGE('gemini') }] } }], usageMetadata: { promptTokenCount: 38, candidatesTokenCount: 700, thoughtsTokenCount: 300 } },
  },
  {
    match: { method: 'GET', url: 'https://consumer-office.example/decisions/2025-14' },
    status: 200,
    body: '<html><body><h1>Decision 2025/14</h1><p>The Consumer Office fined Polyglot Bureau Ltd EUR 12,000 for paying 41 freelance translators 90 days or more after their invoices fell due.</p></body></html>',
  },
  {
    match: { method: 'GET', url: 'https://court.example/rulings/2026-031' },
    status: 200,
    body: '<html><body><h1>Ruling 2026/031</h1><p>The court upheld the fine against Polyglot Bureau Ltd and ordered interest on 17 late invoices.</p></body></html>',
  },
  { match: { method: 'GET', url: 'https://consumer-office.example/decisions/gone' }, status: 404, body: 'Not found' },
]);

// ── The watch list ─────────────────────────────────────────────────────────────
// The sources a Wordbill watch list follows, as they read on the first check, and in
// later/ as they read a week on: the revenue office announces a rule with a date six
// weeks ahead, the notices journal publishes it, and a news site and the XLIFF
// standard's page each show one item more. Every office, journal and site is invented.
const rss = (title, items) =>
  `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>${title}</title>${items
    .map((i) => `<item><title>${i.title}</title><link>${i.link}</link><guid>${i.link}</guid><pubDate>${i.date}</pubDate><description><![CDATA[${i.text}]]></description></item>`)
    .join('')}</channel></rss>`;
const atom = (title, entries) =>
  `<?xml version="1.0" encoding="utf-8"?><feed xmlns="http://www.w3.org/2005/Atom"><title>${title}</title>${entries
    .map((e) => `<entry><title>${e.title}</title><link rel="alternate" href="${e.link}"/><id>${e.link}</id><updated>${e.date}</updated><summary>${e.text}</summary></entry>`)
    .join('')}</feed>`;
const newsPage = (links) => `<!doctype html><html lang="en"><body><nav><a href="/">Home of the XLIFF standard</a></nav><main><h1>News</h1><ul>${links.map((l) => `<li><a href="${l.href}">${l.text}</a></li>`).join('')}</ul></main></body></html>`;
const REVENUE_OLD = [{ title: 'Office hours over the holidays', link: 'https://revenue.example/news/holiday-hours', date: 'Mon, 07 Dec 2026 09:00:00 GMT', text: 'Our offices close from 24 December to 1 January.' }];
const REVENUE_NEW = { title: 'New reporting rule for payments to freelancers', link: 'https://revenue.example/news/freelancer-reporting', date: 'Wed, 23 Dec 2026 09:00:00 GMT', text: 'Businesses that pay freelancers report each payment.' };
const NOTICES_OLD = [{ title: 'Notice 2026-118: fees for copies of records', link: 'https://notices.example/2026/118', date: '2026-12-01T00:00:00Z', text: 'Fees change from 2027-03-01.' }];
const NOTICES_NEW = { title: 'Notice 2026-131: reporting payments to independent contractors', link: 'https://notices.example/2026/131', date: '2026-12-22T00:00:00Z', text: 'The rule takes effect on February 1, 2027.' };
const NEWS_OLD = [{ title: 'Agencies raise per-word rates', link: 'https://translators-weekly.example/2026/rates', date: 'Fri, 11 Dec 2026 08:00:00 GMT', text: 'A survey of agencies.' }];
const NEWS_NEW = { title: 'An AI agent that sends invoices goes viral', link: 'https://translators-weekly.example/2026/agent', date: 'Tue, 22 Dec 2026 08:00:00 GMT', text: 'Freelancers share an agent that drafts invoices.' };
const XLIFF_OLD = [{ href: '/news/2-2-draft', text: 'XLIFF 2.2 draft open for comment' }];
const XLIFF_NEW = { href: '/news/2-2-final', text: 'XLIFF 2.2 approved as a standard' };
const get = (url, body, status = 200) => ({ match: { method: 'GET', url }, status, body });
write('watch.json', [
  get('https://revenue.example/news/rss', rss('Revenue Office news', REVENUE_OLD)),
  get('https://notices.example/feed.atom', atom('Federal Notices', NOTICES_OLD)),
  get('https://xliff.example/news', newsPage(XLIFF_OLD)),
  get('https://translators-weekly.example/feed', rss("Translators' Weekly", NEWS_OLD)),
  get('https://revenue.example/news/freelancer-reporting', '<html><body><h1>New reporting rule for payments to freelancers</h1><p>From 31 January 2027, every business that pays a freelancer more than $600 in a year reports each payment within 30 days.</p></body></html>'),
  get('https://notices.example/2026/131', '<html><body><h1>Notice 2026-131</h1><p>Published 22.12.2026. The rule takes effect on February 1, 2027.</p></body></html>'),
  get('https://gone.example/feed', 'Not found', 404),
  // The rule's official text, which an explainer is built from.
  get('https://notices.example/2026/131/text', '<html><body><h1>Rule 2026-131 on reporting payments to independent contractors</h1><p>Adopted 18 December 2026. This rule takes effect on February 1, 2027.</p><p>Section 2. It applies to every business that pays an independent contractor more than $600 in a calendar year.</p><p>Section 4. The business reports each payment within 30 days of making it.</p><p>Section 7. The first reports are due by 2027-03-02.</p></body></html>'),
]);
mkdirSync(join(out, 'later'), { recursive: true });
writeFileSync(
  join(out, 'later', 'watch-later.json'),
  `${JSON.stringify(
    [
      get('https://revenue.example/news/rss', rss('Revenue Office news', [REVENUE_NEW, ...REVENUE_OLD])),
      get('https://notices.example/feed.atom', atom('Federal Notices', [NOTICES_NEW, ...NOTICES_OLD])),
      get('https://xliff.example/news', newsPage([XLIFF_NEW, ...XLIFF_OLD])),
      get('https://translators-weekly.example/feed', rss("Translators' Weekly", [NEWS_NEW, ...NEWS_OLD])),
    ],
    null,
    2,
  )}\n`,
);

// ── Native examples (the blind native reader) ────────────────────────────────────
// Three invented sites first written in English, whose passages the fixture's
// discovery/native/en.md quotes, each page setting its apostrophes and spaces as a page
// would (an entity, a line break inside a paragraph).
const native = (url, name, passages) =>
  get(
    url,
    `<!doctype html><html lang="en"><head><title>${name}</title><style>p{margin:0}</style></head><body><main><h1>${name}</h1>${passages.map((p) => `<p>${p.replace("'", '&#8217;').replace('. ', '.\n  ')}</p>`).join('')}</main><script>var x = 1;</script></body></html>`,
  );
write('native.json', [
  native(
    "https://translators-guild.example/guides/first-invoice",
    "Translators' Guild",
    [
      "Most agencies will not pay an invoice that leaves out the word count. Put it next to the rate, not on a separate sheet.",
      "If a job comes in under your minimum, bill the minimum. Say so on the invoice, so nobody thinks you made a mistake.",
      "Keep a copy of every purchase order. When a payment is late, it is the first thing the agency will ask for.",
      "Agree on the rate before you start, in writing, even if it is only an email.",
    ],
  ),
  native(
    "https://linguistlife.example/2026/billing-small-jobs",
    "Linguist Life",
    [
      "I used to spend the last Sunday of every month typing invoices from a spreadsheet. It took me years to admit how much I hated it.",
      "Small jobs are where freelancers lose money without noticing. A forty-word certificate takes as long to invoice as a forty-page manual. Do twenty of those in a month and you have given away a day.",
      "My rule is simple: no job goes out without a minimum fee, and no client gets a discount they did not ask for.",
      "Count the source words, not the target words, unless the client tells you otherwise.",
    ],
  ),
  native(
    "https://freelance-desk.example/money/getting-paid-on-time",
    "Freelance Desk",
    [
      "Late payment is rarely personal. Most of the time your invoice is sitting in a queue, waiting for someone to approve it. A short note to that person usually moves it along.",
      "Send the invoice the day you deliver. Every day you wait is a day added to the payment term.",
      "A polite reminder a week after the due date works better than an angry one a month later.",
      "Write the due date as a date, not as a number of days. People read dates; they do not count days.",
    ],
  ),
]);

console.log(`wrote ${out}`);
