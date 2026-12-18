/**
 * Reading the outside pages claims rest on: each page fetched once, and whether it
 * still holds the numbers of the claims that cite it. Shared by `brief-check --fetch`,
 * `competitors write --fetch` and `competitors check`.
 */
import { createHash } from 'node:crypto';

import { numbersIn } from './brief.mjs';
import { HarnessError } from './errors.mjs';
import { request } from './net.mjs';

/** A page's text without its markup, scripts and styles, with its spaces collapsed. */
export function pageText(html) {
  return (html || '')
    .replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

/** A short fingerprint of a page's text, to tell whether it changed between two reads. */
export const fingerprint = (text) => createHash('sha256').update(text).digest('hex').slice(0, 16);

/**
 * Fetches a page: { url, status (the HTTP status, or null where it did not answer),
 * error, text (without markup), hash }.
 */
export async function readSource(url) {
  let res;
  try {
    res = await request({ url });
  } catch (err) {
    if (!(err instanceof HarnessError)) throw err;
    return { url, status: null, error: err.message, text: null, hash: null };
  }
  if (res.status !== 200) return { url, status: res.status, error: `it answers ${res.status}`, text: null, hash: null };
  const text = pageText(res.text);
  return { url, status: 200, error: null, text, hash: fingerprint(text) };
}

/** The numbers of a claim's text that a page's text does not hold. */
export function missingNumbers(claimText, page) {
  const held = new Set(numbersIn(page));
  return numbersIn(claimText).filter((n) => !held.has(n));
}

/**
 * The problems of claims resting on outside sources, one line each: every source must
 * answer, and hold the numbers of the claims that rest on it.
 */
export async function sourceProblems(claims) {
  const out = [];
  const byUrl = new Map();
  for (const c of claims.filter((x) => x.source)) (byUrl.get(c.source.url) ?? byUrl.set(c.source.url, []).get(c.source.url)).push(c);
  for (const [url, cs] of byUrl) {
    const page = await readSource(url);
    if (page.status === null) {
      out.push(`the source ${url} does not answer (${page.error})`);
      continue;
    }
    if (page.status !== 200) {
      out.push(`the source ${url} answers ${page.status}`);
      continue;
    }
    for (const c of cs) for (const n of missingNumbers(c.text, page.text)) out.push(`the source ${url} does not hold ${n} ("${c.text.slice(0, 50)}")`);
  }
  return out;
}
