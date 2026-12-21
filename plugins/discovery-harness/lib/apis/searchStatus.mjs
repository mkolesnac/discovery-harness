/**
 * Google Search's status dashboard (status.search.google.com): the changes Google
 * confirms to its search, such as a core or spam update to its ranking, and the issues
 * it reports with crawling, indexing or serving. Read so the report can say, beside a
 * rise or fall in the site's Google numbers, that Google itself changed something that
 * week; never a reason the plugin gives for a change, only a fact beside it.
 *
 * The dashboard's `incidents.json` lists each with its begin and end (no end while it
 * runs) and its updates. An update Google only announced ahead („Preannounced …",
 * „scheduled to be released") has not begun: it counts from its first other update, on
 * the day that update says it was released, or else the day it was posted.
 *
 * `parseIncidents` and `updatesIn` are pure; `fetchIncidents` reads the dashboard
 * through lib/net.mjs, which replays a recorded response under test.
 */
import { HarnessError } from '../errors.mjs';
import { request } from '../net.mjs';

export const STATUS_URL = 'https://status.search.google.com/incidents.json';
const SITE = 'https://status.search.google.com/';

const AHEAD = /\bpre-?announced?\b|\bscheduled to (?:be released|roll out|begin)\b/i;
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

/** The day an update says it was released on („Released the … on December 2, 2026"), as YYYY-MM-DD, or null. */
export function statedDay(text) {
  const m = /\b(?:released|began|started|rolled out)\b[^.]*?\bon (\w+) (\d{1,2}), (\d{4})/i.exec(String(text ?? ''));
  const month = m ? MONTHS.indexOf(m[1].toLowerCase()) : -1;
  return month < 0 ? null : `${m[3]}-${String(month + 1).padStart(2, '0')}-${m[2].padStart(2, '0')}`;
}

/**
 * The dashboard's incidents in plain fields: [{ name, service, kind ('ranking' or
 * 'issue'), begin, end (YYYY-MM-DD, end null while it runs), url }], newest first. An
 * incident only announced ahead is left out until it begins.
 */
export function parseIncidents(json) {
  if (!Array.isArray(json)) return [];
  const out = [];
  for (const i of json) {
    const updates = (Array.isArray(i?.updates) ? i.updates : []).slice().sort((a, b) => String(a.when ?? a.created).localeCompare(String(b.when ?? b.created)));
    const announced = updates.length > 0 && AHEAD.test(updates[0].text ?? '');
    const started = announced ? updates.find((u) => !AHEAD.test(u.text ?? '')) : null;
    if (announced && !started) continue;
    const when = announced ? statedDay(started.text) ?? String(started.when ?? started.created ?? '').slice(0, 10) : String(i?.begin ?? '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(when)) continue;
    const service = String(i.service_name ?? '');
    out.push({
      name: String(i.external_desc ?? '').trim() || 'An update',
      service,
      kind: service.toLowerCase() === 'ranking' ? 'ranking' : 'issue',
      begin: when,
      end: i.end ? String(i.end).slice(0, 10) : null,
      url: i.uri ? new URL(String(i.uri), SITE).href : SITE,
    });
  }
  return out.sort((a, b) => b.begin.localeCompare(a.begin));
}

/** The incidents that ran on any day from `start` to `end` (inclusive, YYYY-MM-DD). */
export function updatesIn(incidents, start, end) {
  return (incidents || []).filter((i) => i.begin <= end && (i.end === null || i.end >= start));
}

/** The dashboard's incidents, or null where it could not be read (the report then says nothing of them). */
export async function fetchIncidents() {
  try {
    const res = await request({ url: STATUS_URL });
    return res.status === 200 && Array.isArray(res.json) ? parseIncidents(res.json) : null;
  } catch (err) {
    if (err instanceof HarnessError) return null;
    throw err;
  }
}
