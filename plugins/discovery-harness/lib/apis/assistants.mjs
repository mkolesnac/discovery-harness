/**
 * The AI assistants the AI check asks, each through its maker's API with web search
 * on, the question sent as a buyer would type it: no system prompt, no hint of the
 * product. Each assistant has a pure request builder and a pure parser that turns its
 * answer into one shape:
 *
 *   { text, citations: [{ url, title, domain }], searches: [query] }
 *
 * `citations` are the sources the answer cites, in the order cited, each once.
 * `searches` are the web searches the assistant ran to build the answer, in the order
 * run, each once: ChatGPT gives them in its `web_search_call` items, Claude in its
 * `server_tool_use` blocks, Gemini in `groundingMetadata.webSearchQueries`. Perplexity's
 * Sonar API returns none, so its list is empty.
 * `ask` puts a question on the network through lib/net.mjs.
 */
import { DEFAULTS } from '../defaults.mjs';
import { HarnessError } from '../errors.mjs';
import { apiError, request } from '../net.mjs';

const GROUNDING_REDIRECT = 'vertexaisearch.cloud.google.com';

/** A URL's host without `www.`, or null. */
export function domainOf(url) {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return null;
  }
}

function citation(url, title) {
  let domain = domainOf(url);
  // Gemini cites through a Google redirect; its title is then the cited site's domain.
  if (domain === GROUNDING_REDIRECT) domain = /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(title || '') ? title.toLowerCase().replace(/^www\./, '') : null;
  return { url, title: title ?? null, domain };
}

function uniqueQueries(list) {
  const seen = new Set();
  return list.map((q) => (typeof q === 'string' ? q.trim().replace(/\s+/g, ' ') : '')).filter((q) => q && !seen.has(q.toLowerCase()) && seen.add(q.toLowerCase()));
}

function uniqueByUrl(list) {
  const seen = new Set();
  return list.filter((c) => c.url && !seen.has(c.url) && seen.add(c.url));
}

export const BUILD = {
  chatgpt: (question, { model, key, country }) => ({
    method: 'POST',
    url: 'https://api.openai.com/v1/responses',
    headers: { authorization: `Bearer ${key}` },
    body: { model, input: question, tools: [{ type: 'web_search', ...(country ? { user_location: { type: 'approximate', country } } : {}) }] },
  }),
  perplexity: (question, { model, key, country }) => ({
    method: 'POST',
    url: 'https://api.perplexity.ai/chat/completions',
    headers: { authorization: `Bearer ${key}` },
    body: { model, messages: [{ role: 'user', content: question }], ...(country ? { web_search_options: { user_location: { country } } } : {}) },
  }),
  claude: (question, { model, key, country }, earlier = []) => ({
    method: 'POST',
    url: 'https://api.anthropic.com/v1/messages',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    body: {
      model,
      max_tokens: 4096,
      messages: [{ role: 'user', content: question }, ...earlier],
      tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: DEFAULTS.maxSearchesPerAnswer, ...(country ? { user_location: { type: 'approximate', country } } : {}) }],
    },
  }),
  // Gemini's API takes no location: the question's language carries the market.
  gemini: (question, { model, key }) => ({
    method: 'POST',
    url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    headers: { 'x-goog-api-key': key },
    body: { contents: [{ role: 'user', parts: [{ text: question }] }], tools: [{ google_search: {} }] },
  }),
};

export const PARSE = {
  chatgpt(json) {
    const parts = (json?.output || []).filter((o) => o.type === 'message').flatMap((o) => o.content || []).filter((c) => c.type === 'output_text');
    const cites = parts.flatMap((p) => (p.annotations || []).filter((a) => a.type === 'url_citation').map((a) => citation(a.url, a.title)));
    const calls = (json?.output || []).filter((o) => o.type === 'web_search_call' && o.action?.type === 'search');
    const searches = calls.flatMap((o) => [o.action.query, ...(Array.isArray(o.action.queries) ? o.action.queries : [])]);
    return { text: parts.map((p) => p.text).join('\n\n'), citations: uniqueByUrl(cites), searches: uniqueQueries(searches) };
  },
  perplexity(json) {
    const text = json?.choices?.[0]?.message?.content ?? '';
    const results = json?.search_results || [];
    const urls = json?.citations || results.map((r) => r.url);
    const titleOf = (u) => results.find((r) => r.url === u)?.title ?? null;
    return { text, citations: uniqueByUrl(urls.map((u) => citation(u, titleOf(u)))), searches: [] };
  },
  claude(json) {
    const blocks = (json?.content || []).filter((b) => b.type === 'text');
    const cites = blocks.flatMap((b) => (b.citations || []).filter((c) => c.url).map((c) => citation(c.url, c.title)));
    const searches = (json?.content || []).filter((b) => b.type === 'server_tool_use' && b.name === 'web_search').map((b) => b.input?.query);
    return { text: blocks.map((b) => b.text).join(''), citations: uniqueByUrl(cites), searches: uniqueQueries(searches) };
  },
  gemini(json) {
    const cand = json?.candidates?.[0];
    const text = (cand?.content?.parts || []).map((p) => p.text || '').join('');
    const chunks = cand?.groundingMetadata?.groundingChunks || [];
    const searches = cand?.groundingMetadata?.webSearchQueries || [];
    return { text, citations: uniqueByUrl(chunks.filter((c) => c.web).map((c) => citation(c.web.uri, c.web.title))), searches: uniqueQueries(searches) };
  },
};

/** Asks one assistant one question. Returns { text, citations, searches, model }. */
export async function ask(name, question, { model, key, country = null, env = process.env }) {
  if (!BUILD[name]) throw new HarnessError(`unknown assistant "${name}"`);
  let res = await request(BUILD[name](question, { model, key, country }), env);
  // Claude may pause a long search turn; the paused answer is sent back to go on.
  for (let i = 0; name === 'claude' && res.status === 200 && res.json?.stop_reason === 'pause_turn' && i < 3; i++) {
    res = await request(BUILD.claude(question, { model, key, country }, [{ role: 'assistant', content: res.json.content }]), env);
  }
  if (res.status === 401 || res.status === 403) throw new HarnessError(`${name}: the API key was refused (${apiError(res)})`);
  if (res.status === 404) throw new HarnessError(`${name}: the model ${model} is not offered (${apiError(res)}); set DISCOVERY_HARNESS_MODEL_${name.toUpperCase()} to one that is`);
  if (res.status !== 200) throw new HarnessError(`${name}: ${apiError(res)}`);
  return { ...PARSE[name](res.json), model };
}

/**
 * A research step's request (part 7): the prompt alone, with no web search and no
 * system prompt, and the answer's length capped, so its cost can be counted from what
 * the API reports it used.
 */
export const GENERATE = {
  chatgpt: (prompt, { model, key, maxTokens }) => ({
    method: 'POST',
    url: 'https://api.openai.com/v1/responses',
    headers: { authorization: `Bearer ${key}` },
    body: { model, input: prompt, max_output_tokens: maxTokens },
  }),
  perplexity: (prompt, { model, key, maxTokens }) => ({
    method: 'POST',
    url: 'https://api.perplexity.ai/chat/completions',
    headers: { authorization: `Bearer ${key}` },
    body: { model, messages: [{ role: 'user', content: prompt }], max_tokens: maxTokens },
  }),
  claude: (prompt, { model, key, maxTokens }) => ({
    method: 'POST',
    url: 'https://api.anthropic.com/v1/messages',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    body: { model, max_tokens: maxTokens, messages: [{ role: 'user', content: prompt }] },
  }),
  gemini: (prompt, { model, key, maxTokens }) => ({
    method: 'POST',
    url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    headers: { 'x-goog-api-key': key },
    body: { contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: maxTokens } },
  }),
};

/** The tokens an answer used, as its API reports them: { input, output }, or null where it reports none. */
export const USAGE = {
  chatgpt: (j) => (j?.usage ? { input: j.usage.input_tokens ?? 0, output: j.usage.output_tokens ?? 0 } : null),
  perplexity: (j) => (j?.usage ? { input: j.usage.prompt_tokens ?? 0, output: j.usage.completion_tokens ?? 0 } : null),
  claude: (j) => (j?.usage ? { input: (j.usage.input_tokens ?? 0) + (j.usage.cache_creation_input_tokens ?? 0) + (j.usage.cache_read_input_tokens ?? 0), output: j.usage.output_tokens ?? 0 } : null),
  gemini: (j) => (j?.usageMetadata ? { input: j.usageMetadata.promptTokenCount ?? 0, output: (j.usageMetadata.candidatesTokenCount ?? 0) + (j.usageMetadata.thoughtsTokenCount ?? 0) } : null),
};

/** Asks one model a research step's prompt. Returns { text, usage, model }. */
export async function generate(name, prompt, { model, key, maxTokens, env = process.env }) {
  if (!GENERATE[name]) throw new HarnessError(`unknown assistant "${name}"`);
  const res = await request(GENERATE[name](prompt, { model, key, maxTokens }), env);
  if (res.status === 401 || res.status === 403) throw new HarnessError(`${name}: the API key was refused (${apiError(res)})`);
  if (res.status === 404) throw new HarnessError(`${name}: the model ${model} is not offered (${apiError(res)}); set DISCOVERY_HARNESS_MODEL_${name.toUpperCase()} to one that is`);
  if (res.status !== 200) throw new HarnessError(`${name}: ${apiError(res)}`);
  return { text: PARSE[name](res.json).text, usage: USAGE[name](res.json), model };
}
