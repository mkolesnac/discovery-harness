/**
 * A competitor record (part 4): what a watched competitor offers, every line resting on
 * a public page with the date it was read. Kept in the site's repository at
 * `discovery/competitors/<slug>.md`, written by `discovery-harness competitors write`
 * alone. Its form:
 *
 *   # Ledgerly, as discovery-harness reads it
 *
 *   Watched since 2026-12-17, written 2026-12-17. Site: https://ledgerly.example.
 *
 *   ## What it is
 *   - Invoicing for small agencies and freelancers. [source: https://ledgerly.example/, read 2026-12-17]
 *   ## What it offers
 *   ## What it does not offer
 *   ## Prices
 *   ## Who it is for
 *
 * Its JSON (`competitors write`'s stdin):
 *
 *   { "name": "Ledgerly", "site": "https://ledgerly.example",
 *     "lines": [{ "section": "Prices", "text": "…", "source": { "url", "read" } }] }
 *
 * A line never rests on an AI answer, on the product record or on the product's own
 * site: only on a page that says it, read on the date given. `checkRecord` holds a
 * record to the rules; `lineStates` says what a weekly re-read found; `comparisonState`
 * whether a comparison page still rests on lines that hold.
 */
import { hasQuote, hasRating, slugOf } from './brief.mjs';
import { COMPETITOR_SECTIONS } from './defaults.mjs';
import { domainOf, onSite } from './mention.mjs';
import { missingNumbers } from './sources.mjs';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const LINE = /^-\s+(.+?)\s+\[source:\s*(\S+?),?\s+read\s+(\d{4}-\d{2}-\d{2})\]\s*$/;

/** A competitor's slug, from its name. */
export const competitorSlug = (name) => slugOf('', name);

/** Days from one date to a later one. */
export const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);

/** The record's text from its JSON. */
export function formatRecord(r, { since, written }) {
  const L = [`# ${r.name.trim()}, as discovery-harness reads it`, '', `Watched since ${since}, written ${written}. Site: ${r.site}.`, ''];
  for (const section of COMPETITOR_SECTIONS) {
    const lines = r.lines.filter((l) => l.section === section);
    if (!lines.length) continue;
    L.push(`## ${section}`, '', ...lines.map((l) => `- ${l.text.trim()} [source: ${l.source.url}, read ${l.source.read}]`), '');
  }
  return L.join('\n');
}

/** The record parsed back: { name, site, since, written, lines }. */
export function parseRecord(text) {
  const lines = [];
  let section = null;
  for (const raw of (text || '').split('\n')) {
    const h = /^##\s+(.+?)\s*$/.exec(raw);
    if (h) section = h[1];
    else if (section) {
      const m = LINE.exec(raw.trim());
      if (m) lines.push({ section, text: m[1], source: { url: m[2], read: m[3] } });
    }
  }
  return {
    name: /^#\s+(.+?), as discovery-harness reads it/m.exec(text)?.[1] ?? null,
    site: /Site: (\S+?)\.?$/m.exec(text)?.[1] ?? null,
    since: /Watched since (\d{4}-\d{2}-\d{2})/.exec(text)?.[1] ?? null,
    written: /written (\d{4}-\d{2}-\d{2})/.exec(text)?.[1] ?? null,
    lines,
  };
}

/**
 * The record's problems, one line each: empty when it may be written. `watched` is the
 * settings' competitors, `ownDomains` the product's, `records` the slugs with a record
 * already.
 */
export function checkRecord(r, { watched = [], ownDomains = [], today, records = [], maxRecords = Infinity }) {
  const errors = [];
  const name = r.name?.trim();
  if (!name) return ['the record names no competitor'];
  const known = watched.find((c) => c.name.toLowerCase() === name.toLowerCase());
  if (!known) errors.push(`${name} is not a watched competitor: add it to the settings first (setup --set competitors=…)`);
  if (!r.site || !/^https?:\/\/[^\s/]+/.test(r.site)) errors.push('the record has no site address');
  const slug = competitorSlug(name);
  if (!records.includes(slug) && records.length >= maxRecords) errors.push(`${records.length} competitors have a record, the most there may be (${maxRecords})`);
  const lines = Array.isArray(r.lines) ? r.lines : [];
  if (!lines.some((l) => l.section === 'What it is')) errors.push('"What it is" holds no line');
  const own = [known?.domain, domainOf(r.site)].filter(Boolean);
  const seen = new Set();
  for (const l of lines) {
    const label = `line "${(l.text || '').slice(0, 50)}${(l.text || '').length > 50 ? '…' : ''}"`;
    if (!COMPETITOR_SECTIONS.includes(l.section)) errors.push(`${label}: the section "${l.section ?? ''}" is none of ${COMPETITOR_SECTIONS.join(', ')}`);
    if (!l.text?.trim()) errors.push(`${label}: it says nothing`);
    const url = l.source?.url;
    const read = l.source?.read;
    if (!url || !/^https?:\/\//.test(url)) {
      errors.push(`${label}: it rests on no page: give the address it was read at`);
      continue;
    }
    if (!read || !DATE.test(read)) errors.push(`${label}: the page has no date it was read`);
    else if (today && read > today) errors.push(`${label}: the page was read ${read}, after today`);
    const domain = domainOf(url);
    if (ownDomains.some((d) => onSite(domain, d))) errors.push(`${label}: it rests on the product's own site; a line about a competitor rests on a page that is not the product's`);
    if (hasRating(l.text) && own.some((d) => onSite(domain, d))) errors.push(`${label}: a rating rests on the site that shows it, never on the competitor's own words`);
    if (hasQuote(l.text)) errors.push(`${label}: a line says what the page says in plain words, not as a quote`);
    const key = `${l.text}\u0000${url}`;
    if (seen.has(key)) errors.push(`${label}: it is in the record twice`);
    seen.add(key);
  }
  return errors;
}

/** A line's key, to find it again in a record or a check. */
export const lineKey = (l) => `${l.text.trim()}\u0000${l.source?.url ?? l.url}`;

/**
 * What a re-read found for each line of a record: holds (the page answers and still
 * holds the line's numbers), changed (it answers, a number is gone), gone (it does not
 * answer). `pages` maps an address to `readSource`'s result; `prevHashes` an address to
 * its fingerprint at the last check, so a page whose text moved is marked `pageChanged`.
 */
export function lineStates(slug, record, pages, prevHashes = {}) {
  return record.lines.map((l) => {
    const p = pages.get(l.source.url);
    const base = { slug, competitor: record.name, section: l.section, text: l.text, url: l.source.url, read: l.source.read };
    if (!p || p.status !== 200) return { ...base, state: 'gone', why: p?.error ?? 'not read', missing: [], pageChanged: null };
    const missing = missingNumbers(l.text, p.text);
    const before = prevHashes[l.source.url];
    return { ...base, state: missing.length ? 'changed' : 'holds', missing, pageChanged: before ? before !== p.hash : null };
  });
}

/**
 * Whether a comparison page still rests on lines that hold: { stale, reasons }. A row's
 * competitor side must still be in the record with the date it was read, younger than
 * `maxDays`, and not found changed or gone by the newest check (`checked`, line
 * states).
 */
export function comparisonState(compare, record, { checked = [], today, maxDays }) {
  const reasons = [];
  if (!record) return { stale: true, reasons: [`${compare.competitor} has no record any more`] };
  const byKey = new Map(record.lines.map((l) => [lineKey(l), l]));
  const states = new Map(checked.map((s) => [`${s.text.trim()}\u0000${s.url}`, s]));
  for (const row of compare.rows) {
    const t = row.theirs;
    const short = `"${t.text.slice(0, 50)}${t.text.length > 50 ? '…' : ''}"`;
    const line = byKey.get(lineKey(t));
    if (!line) reasons.push(`the record no longer says ${short}`);
    else if (line.source.read !== t.source.read) reasons.push(`${short} was read again on ${line.source.read}; the page shows ${t.source.read}`);
    if (today && maxDays && daysBetween(t.source.read, today) > maxDays) reasons.push(`${short} was read ${daysBetween(t.source.read, today)} days ago, more than ${maxDays}`);
    const s = states.get(lineKey(t));
    if (s?.state === 'changed') reasons.push(`${short}: its page no longer holds ${s.missing.join(', ')}`);
    if (s?.state === 'gone') reasons.push(`${short}: its page is gone (${s.why})`);
  }
  return { stale: reasons.length > 0, reasons };
}
