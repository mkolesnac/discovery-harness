/**
 * Every network call the plugin makes goes through `request`.
 *
 * With DISCOVERY_HARNESS_REPLAY set to a folder, nothing goes over the network: each
 * request is answered from the recorded responses in that folder's *.json files, so the
 * tests and a dry run need no network and no keys. A recording is
 *
 *   { "match": { "method": "POST", "url": "https://…", "body": "a substring of the body" },
 *     "status": 200, "body": { … } | "text" }
 *
 * `url` matches exactly, or as a prefix where it ends in `*`. `body`, where given, must
 * occur in the request's body as sent. A recorded redirect gives its target as
 * `"location"`. The first recording that matches answers; a
 * request none matches fails, naming it, so a fixture never answers by accident.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { DEFAULTS } from './defaults.mjs';
import { HarnessError } from './errors.mjs';

/** The recordings of a replay folder, in file-name order. */
export function loadRecordings(dir) {
  const out = [];
  for (const name of readdirSync(dir).filter((n) => n.endsWith('.json')).sort()) {
    const data = JSON.parse(readFileSync(join(dir, name), 'utf8'));
    for (const r of Array.isArray(data) ? data : [data]) out.push({ ...r, file: name });
  }
  return out;
}

/** The recording that answers a request, or null. */
export function findRecording(recordings, { method, url, body }) {
  return (
    recordings.find((r) => {
      const m = r.match || {};
      if ((m.method || 'GET').toUpperCase() !== method.toUpperCase()) return false;
      const urlOk = m.url.endsWith('*') ? url.startsWith(m.url.slice(0, -1)) : url === m.url;
      if (!urlOk) return false;
      return m.body === undefined || (body ?? '').includes(m.body);
    }) ?? null
  );
}

const cache = new Map();

function replay(dir, req) {
  if (!cache.has(dir)) cache.set(dir, loadRecordings(dir));
  const found = findRecording(cache.get(dir), req);
  if (!found) throw new HarnessError(`no recorded response for ${req.method} ${req.url}${req.body ? ` (body ${req.body.slice(0, 120)}…)` : ''} in ${dir}`);
  const text = typeof found.body === 'string' ? found.body : JSON.stringify(found.body);
  return { status: found.status ?? 200, text, json: typeof found.body === 'string' ? tryJson(found.body) : found.body, location: found.location ?? null, robotsTag: found.robotsTag ?? null };
}

function tryJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * One HTTP request: { method, url, headers, body (an object is sent as JSON), follow
 * (false: a redirect is returned, not followed) } → { status, text, json, location,
 * robotsTag (the X-Robots-Tag header, or null) }.
 * A network failure throws a HarnessError naming the host.
 */
export async function request({ method = 'GET', url, headers = {}, body, follow = true, timeoutSeconds = DEFAULTS.requestTimeoutSeconds }, env = process.env) {
  const payload = body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body);
  const sendHeaders = body !== undefined && typeof body !== 'string' ? { 'content-type': 'application/json', ...headers } : headers;
  if (env.DISCOVERY_HARNESS_REPLAY) return replay(env.DISCOVERY_HARNESS_REPLAY, { method, url, body: payload });
  let res;
  try {
    res = await fetch(url, { method, headers: sendHeaders, body: payload, redirect: follow ? 'follow' : 'manual', signal: AbortSignal.timeout(timeoutSeconds * 1000) });
  } catch (err) {
    throw new HarnessError(`could not reach ${new URL(url).host}: ${err.cause?.message || err.message}`);
  }
  const text = await res.text();
  return { status: res.status, text, json: tryJson(text), location: res.headers.get('location'), robotsTag: res.headers.get('x-robots-tag') };
}

/** The message an API's error body carries, for a one-line failure. */
export function apiError(res) {
  const j = res.json;
  const msg = j?.error?.message || j?.error?.status || (typeof j?.error === 'string' ? j.error : null) || j?.message || res.text.slice(0, 200);
  return `HTTP ${res.status}${msg ? `: ${msg}` : ''}`;
}
