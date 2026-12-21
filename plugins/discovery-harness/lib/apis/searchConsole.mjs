/**
 * Google Search Console, read through a service account: its key file signs a token
 * request (RS256, Node's own crypto, no Google library), and the token reads
 *
 *   - the properties the account may see (sites.list),
 *   - search data: impressions, clicks, click rate and position by search, page or day
 *     (searchAnalytics.query), and what Google's AI answers sent (its generativeAi scope),
 *   - one page's index status as Google holds it (urlInspection.index.inspect).
 *
 * The request builders and parsers are pure; `client` puts them on the network
 * through lib/net.mjs, which replays recorded responses under test.
 */
import { createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { HarnessError } from '../errors.mjs';
import { apiError, request } from '../net.mjs';

export const TOKEN_URL = 'https://oauth2.googleapis.com/token';
export const SCOPE = 'https://www.googleapis.com/auth/webmasters.readonly';
const API = 'https://www.googleapis.com/webmasters/v3';
const INSPECT = 'https://searchconsole.googleapis.com/v1/urlInspection/index:inspect';

const b64url = (s) => Buffer.from(s).toString('base64url');

/** The signed assertion a service account trades for a token (RFC 7523). */
export function signedAssertion(key, nowSeconds = Math.floor(Date.now() / 1000)) {
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64url(JSON.stringify({ iss: key.client_email, scope: SCOPE, aud: TOKEN_URL, iat: nowSeconds, exp: nowSeconds + 3600 }));
  const signer = createSign('RSA-SHA256');
  signer.update(`${header}.${claims}`);
  return `${header}.${claims}.${signer.sign(key.private_key).toString('base64url')}`;
}

/**
 * The search-analytics request for a date range and dimensions. `scope: 'generativeAi'`
 * asks for what Google's AI answers (AI Overviews and AI Mode) showed and sent: clicks,
 * impressions and click rate by page, country, device or date, from 2026-05-18, with no
 * searches and no position. Those numbers are already inside the plain request's.
 */
export function analyticsBody({ startDate, endDate, dimensions, rowLimit, startRow = 0, scope = null }) {
  return { startDate, endDate, ...(scope ? { scope } : {}), dimensions, rowLimit, startRow, dataState: 'all', type: 'web' };
}

/** Search-analytics rows as objects keyed by dimension: [{ query, clicks, impressions, ctr, position }]. */
export function parseRows(json, dimensions) {
  return (json?.rows || []).map((r) => {
    const row = {};
    dimensions.forEach((d, i) => {
      row[d] = r.keys?.[i];
    });
    return { ...row, clicks: r.clicks ?? 0, impressions: r.impressions ?? 0, ctr: r.ctr ?? 0, position: r.position ?? null };
  });
}

/** The property's site URL for a property name: `sc-domain:x.com` → https://x.com/, a URL prefix as it is. */
export function propertyUrl(property) {
  return property.startsWith('sc-domain:') ? `https://${property.slice('sc-domain:'.length)}/` : property;
}

/** One page's index status in plain fields. */
export function parseInspection(json) {
  const r = json?.inspectionResult?.indexStatusResult || {};
  return {
    verdict: r.verdict ?? 'VERDICT_UNSPECIFIED',
    coverageState: r.coverageState ?? null,
    indexingState: r.indexingState ?? null,
    robotsTxtState: r.robotsTxtState ?? null,
    pageFetchState: r.pageFetchState ?? null,
    lastCrawlTime: r.lastCrawlTime ?? null,
    googleCanonical: r.googleCanonical ?? null,
    userCanonical: r.userCanonical ?? null,
  };
}

/** A client on the network. `keyPath` is the service account's key file. */
export function client({ keyPath, env = process.env, now = () => Date.now() }) {
  let token = null;
  async function auth() {
    if (token) return token;
    let key;
    try {
      key = JSON.parse(readFileSync(keyPath, 'utf8'));
    } catch {
      throw new HarnessError('the Search Console key file is missing or unreadable (discovery-harness doctor says where it goes)');
    }
    const body = new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: signedAssertion(key, Math.floor(now() / 1000)) }).toString();
    const res = await request({ method: 'POST', url: TOKEN_URL, headers: { 'content-type': 'application/x-www-form-urlencoded' }, body }, env);
    if (res.status !== 200 || !res.json?.access_token) throw new HarnessError(`Google refused the service account's key (${apiError(res)})`);
    token = res.json.access_token;
    return token;
  }
  async function call(method, url, body) {
    const res = await request({ method, url, headers: { authorization: `Bearer ${await auth()}` }, body }, env);
    if (res.status === 403) throw new HarnessError(`Search Console said no (${apiError(res)}): the service account must be a user of the property`);
    if (res.status !== 200) throw new HarnessError(`Search Console failed (${apiError(res)})`);
    return res.json;
  }
  return {
    async sites() {
      const json = await call('GET', `${API}/sites`);
      return (json?.siteEntry || []).map((s) => ({ property: s.siteUrl, permission: s.permissionLevel }));
    },
    /** Every row of a range, page by page. Returns { rows, firstIncompleteDate }. */
    async analytics(property, { startDate, endDate, dimensions, rowLimit, scope = null }) {
      const rows = [];
      let firstIncompleteDate = null;
      for (let startRow = 0; ; startRow += rowLimit) {
        const json = await call('POST', `${API}/sites/${encodeURIComponent(property)}/searchAnalytics/query`, analyticsBody({ startDate, endDate, dimensions, rowLimit, startRow, scope }));
        const page = parseRows(json, dimensions);
        rows.push(...page);
        firstIncompleteDate = json?.metadata?.firstIncompleteDate ?? firstIncompleteDate;
        if (page.length < rowLimit) break;
      }
      return { rows, firstIncompleteDate };
    },
    async inspect(property, url) {
      return parseInspection(await call('POST', INSPECT, { inspectionUrl: url, siteUrl: property }));
    },
  };
}
