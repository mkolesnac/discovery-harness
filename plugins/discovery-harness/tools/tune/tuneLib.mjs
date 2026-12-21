/**
 * The pure half of `discovery-harness tune` (part 5): which pages already on the site
 * are worth a fix, and why, from the history, the site's pages and the briefs. Every
 * line of evidence is written here, from measured numbers, so a tuning brief's "Why"
 * holds no number the history does not.
 *
 *   title    a page Google shows on its first page that is clicked far less than the
 *            site's other first-page pages
 *   links    a page no other page links to; a link its brief asked for that is not there
 *   refresh  a page written from a brief whose product facts, sources or question no
 *            longer hold, or that moved nothing for weeks
 *   retire   a page that moved nothing for weeks, or whose question was retired
 *   split    two of the site's pages take turns for one search, so neither holds it:
 *            the run reads both and picks links, an update or a retire (merge and
 *            redirect) for the weaker one
 *   update   no signal of its own: the run reads a page against the product record and
 *            the app's recent changes, and quotes what no longer holds or what it lacks
 */
import { factSection, numbersIn } from '../../lib/brief.mjs';
import { DEFAULTS, TUNING_KINDS } from '../../lib/defaults.mjs';
import { weekRange, shiftWeek } from '../../lib/weeks.mjs';

const nf = new Intl.NumberFormat('en-US');
const pct = (n) => `${(n * 100).toFixed(1)}%`;
const norm = (u) => (u || '').replace(/\/+$/, '') || '/';
const shortDate = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

/** A route's address on the site. */
export const urlOf = (siteUrl, route) => `${siteUrl.replace(/\/+$/, '')}${route}`;

/**
 * A page's numbers over some search weeks (search.json each): { impressions, clicks,
 * ctr, position (weighted by impressions), weeks }. `urls` is one address or several,
 * summed.
 */
export function pageNumbers(weeks, urls) {
  const want = new Set([urls].flat().map(norm));
  let impressions = 0;
  let clicks = 0;
  let weighted = 0;
  for (const w of weeks) {
    for (const p of w.pages || []) {
      if (!want.has(norm(p.page))) continue;
      impressions += p.impressions;
      clicks += p.clicks;
      weighted += (p.position ?? 0) * p.impressions;
    }
  }
  let aiImpressions = 0;
  let aiClicks = 0;
  let aiWeeks = 0;
  for (const w of weeks) {
    if (!w.generativeAi?.pages) continue;
    aiWeeks += 1;
    for (const p of w.generativeAi.pages) if (want.has(norm(p.page))) {
      aiImpressions += p.impressions;
      aiClicks += p.clicks;
    }
  }
  return {
    impressions,
    clicks,
    ctr: impressions ? clicks / impressions : 0,
    position: impressions ? Number((weighted / impressions).toFixed(1)) : null,
    weeks: weeks.length,
    // What Google's AI answers showed and sent, inside the numbers above; null with no such data.
    inAiAnswers: aiWeeks ? { impressions: aiImpressions, clicks: aiClicks, weeks: aiWeeks } : null,
  };
}

/** The searches Google showed a page for over some weeks, summed, most shown first. */
export function pageSearches(weeks, url, n = 5) {
  const by = new Map();
  for (const w of weeks) {
    for (const q of w.queryPages || []) {
      if (norm(q.page) !== norm(url)) continue;
      const s = by.get(q.query) ?? by.set(q.query, { query: q.query, impressions: 0, clicks: 0, weighted: 0 }).get(q.query);
      s.impressions += q.impressions;
      s.clicks += q.clicks;
      s.weighted += (q.position ?? 0) * q.impressions;
    }
  }
  return [...by.values()]
    .map((s) => ({ query: s.query, impressions: s.impressions, clicks: s.clicks, position: s.impressions ? Number((s.weighted / s.impressions).toFixed(1)) : null }))
    .sort((a, b) => b.impressions - a.impressions || a.query.localeCompare(b.query))
    .slice(0, n);
}

/**
 * The split signals: route → lines, one per search two of the site's pages take turns
 * for. `weeks` are [week, search.json] pairs, oldest first; `routeOf` maps a page's
 * address to its route (null where it is no page of the site). Each pair is named once
 * on each page, with the other page, the shares, and how often Google's choice changed.
 */
export function splitSignals(weeks, routeOf, lim = DEFAULTS) {
  const by = new Map();
  for (const [w, s] of weeks) {
    for (const r of s?.queryPages || []) {
      const route = routeOf(r.page);
      if (!route) continue;
      const q = by.get(r.query) ?? by.set(r.query, { pages: new Map(), lead: new Map() }).get(r.query);
      const p = q.pages.get(route) ?? q.pages.set(route, { impressions: 0, weighted: 0 }).get(route);
      p.impressions += r.impressions;
      p.weighted += (r.position ?? 0) * r.impressions;
      const cur = q.lead.get(w);
      if (!cur || r.impressions > cur.impressions) q.lead.set(w, { route, impressions: r.impressions });
    }
  }
  const out = new Map();
  const add = (route, line) => out.set(route, [...(out.get(route) || []), line]);
  for (const [query, q] of [...by.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const total = [...q.pages.values()].reduce((n, p) => n + p.impressions, 0);
    if (total < lim.splitMinImpressions) continue;
    const ranked = [...q.pages.entries()].map(([route, p]) => ({ route, share: p.impressions / total, position: p.impressions ? p.weighted / p.impressions : null })).sort((a, b) => b.share - a.share || a.route.localeCompare(b.route));
    const [a, b] = ranked;
    if (!b || b.share < lim.splitMinShare) continue;
    if (a.position !== null && b.position !== null && a.position <= lim.splitBothTop && b.position <= lim.splitBothTop) continue;
    const leads = weeks.map(([w]) => q.lead.get(w)?.route).filter(Boolean);
    const flips = leads.slice(1).filter((r, i) => r !== leads[i]).length;
    if (flips < lim.splitMinFlips) continue;
    const period = periodOf(weeks.map(([w]) => w));
    const line = (me, other) => `Shares the search "${query}" with ${other.route} over ${period}: ${pct(me.share)} of its showings on the site here, ${pct(other.share)} there, at places ${me.position?.toFixed(1) ?? '–'} and ${other.position?.toFixed(1) ?? '–'}, and the page Google showed most changed ${flips} times.`;
    add(a.route, line(a, b));
    add(b.route, line(b, a));
  }
  return out;
}

/** The period some search weeks cover, in words: "the 4 weeks to Dec 13". */
export const periodOf = (weekIds) => (weekIds.length ? `the ${weekIds.length} week${weekIds.length === 1 ? '' : 's'} to ${shortDate(weekRange(weekIds.at(-1)).end)}` : 'no weeks');

/**
 * The title signal of each page: a page shown at least `tuneMinImpressions` times at a
 * place of `tuneMaxPosition` or better, clicked at less than `tuneClickShare` of the
 * rate of the site's other pages there. The peers' rate is the site's own, never an
 * industry figure; with fewer than two peers there is nothing to compare, and no signal.
 * `numbers` maps a route to its pageNumbers. Returns route → line.
 */
export function titleSignals(numbers, { period, lim = DEFAULTS }) {
  const first = [...numbers.entries()].filter(([, n]) => n.impressions > 0 && n.position !== null && n.position <= lim.tuneMaxPosition);
  const out = new Map();
  for (const [route, n] of first) {
    if (n.impressions < lim.tuneMinImpressions) continue;
    const peers = first.filter(([r]) => r !== route);
    if (peers.length < 2) continue;
    const imp = peers.reduce((s, [, p]) => s + p.impressions, 0);
    const rate = imp ? peers.reduce((s, [, p]) => s + p.clicks, 0) / imp : 0;
    if (!rate || n.ctr >= rate * lim.tuneClickShare) continue;
    out.set(route, `Shown ${nf.format(n.impressions)} times in Google over ${period} at place ${n.position} on average, and clicked ${pct(n.ctr)} of the time; the site's ${peers.length} other pages at places 1 to ${lim.tuneMaxPosition} were clicked ${pct(rate)} of the time.`);
  }
  return out;
}

/**
 * The link signals: route → lines. A page no other page links to (the homepage aside);
 * a link a live page's brief asked for ("Links": to and from) that the site lacks.
 */
export function linkSignals(pages, briefs) {
  const out = new Map();
  const add = (route, line) => (out.get(route) ?? out.set(route, []).get(route)).push(line);
  const byRoute = new Map(pages.map((p) => [p.route, p]));
  for (const p of pages) {
    if (p.route === '/') continue;
    if (!pages.some((o) => o.route !== p.route && (o.links || []).includes(p.route))) add(p.route, 'No other page of the site links to it.');
  }
  for (const b of briefs) {
    const page = byRoute.get(b.route);
    if (!page) continue;
    for (const to of b.links?.to || []) if (byRoute.has(to) && !(page.links || []).includes(to)) add(b.route, `Its brief asks it to link to ${to}, and it does not.`);
    for (const from of b.links?.from || []) if (byRoute.get(from) && !(byRoute.get(from).links || []).includes(b.route)) add(b.route, `Its brief asks ${from} to link to it, and that page does not.`);
  }
  return out;
}

/**
 * What no longer holds of a brief's page: lines, each a reason to refresh it. A claim
 * resting on a section of the product record that is gone, or that no longer holds the
 * claim's numbers; the brief's question retired from the set; an outside source that no
 * longer answers or holds its numbers (`sourceProblems`, where the run read them); a
 * page last written or refreshed `reviewMaxDays` days or more before `today`.
 */
export function staleLines(brief, { factSections, retired = [], sourceProblems = [], today = null, reviewMaxDays = Infinity }) {
  const out = [];
  // Merging a page's branch is its author's review: a page not written or refreshed in a year shows a stale „Last reviewed".
  const reviewed = brief.refreshed ?? brief.written;
  if (today && reviewed && (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${reviewed}T00:00:00Z`)) / 86400000 >= reviewMaxDays) out.push(`It was last reviewed on ${reviewed}, over ${reviewMaxDays} days ago: its author reads it again and its facts and sources are checked.`);
  for (const c of [...brief.claims, ...(brief.unique || [])].filter((x) => x.fact)) {
    const sec = factSection(c.fact, factSections);
    if (!sec) {
      out.push(`It says "${c.text}", resting on the product record's "${c.fact}", which the record no longer has.`);
      continue;
    }
    const held = new Set(numbersIn(factSections[sec]));
    const gone = numbersIn(c.text).filter((n) => !held.has(n));
    if (gone.length) out.push(`It says "${c.text}", and the product record's "${sec}" no longer holds ${gone.join(', ')}.`);
  }
  if (brief.questionId && retired.includes(brief.questionId)) out.push(`The buyer question it answers (${brief.questionId}) was retired from the question set.`);
  for (const p of sourceProblems) out.push(`Its source: ${p}.`);
  return out;
}

/**
 * Whether a live page moved nothing: in the sitemap since `quietWeeks` weeks at least
 * (by the index takes), no impressions in any of the last `quietWeeks` search weeks
 * (the history holds that many), and, where its brief has a question, no answer this
 * week naming the product or citing the page. Returns the line, or null.
 */
export function quietLine({ liveSince, week, searchWeeks, impressions, answers = null, quietWeeks = DEFAULTS.pageQuietWeeks }) {
  if (!liveSince || liveSince > shiftWeek(week, -quietWeeks)) return null;
  if (searchWeeks.length < quietWeeks || impressions > 0) return null;
  if (answers && answers.some((r) => r.mentioned || r.citesPage)) return null;
  return `In the sitemap since ${liveSince} and shown in Google not once over ${periodOf(searchWeeks)}${answers ? ', and no AI answer to its question names the product or cites it' : ''}.`;
}

/**
 * Every page with its signals, as `tune` prints it. `pages` are the site's pages as read
 * (route, url, title, h1, description, links), `numbers` route → pageNumbers,
 * `searches` route → pageSearches, `briefs` the page briefs, `stale` route → lines,
 * `quiet` route → line, `titles` route → line, `links` route → lines, `splits` route →
 * lines (splitSignals), `tunings` the
 * tuning briefs, `today`.
 */
export function pageEvidence({ pages, numbers, searches, briefs, stale, quiet, titles, links, splits = new Map(), tunings, today, lim = DEFAULTS }) {
  const byRoute = new Map(briefs.map((b) => [b.route, b]));
  return pages.map((p) => {
    const brief = byRoute.get(p.route) ?? null;
    const last = tunings.filter((t) => t.route === p.route).sort((a, b) => b.written.localeCompare(a.written))[0] ?? null;
    const signals = [];
    if (titles.get(p.route)) signals.push({ kind: 'title', why: [titles.get(p.route)] });
    if (links.get(p.route)?.length) signals.push({ kind: 'links', why: links.get(p.route) });
    if (splits.get(p.route)?.length) signals.push({ kind: 'split', why: splits.get(p.route) });
    const staleWhy = stale.get(p.route) || [];
    const q = quiet.get(p.route);
    if (brief && (staleWhy.length || q)) signals.push({ kind: 'refresh', why: [...staleWhy, ...(q ? [q] : [])] });
    const retiredQ = staleWhy.filter((l) => l.startsWith('The buyer question'));
    if (p.route !== '/' && (q || retiredQ.length)) signals.push({ kind: 'retire', why: [...(q ? [q] : []), ...retiredQ] });
    const nextFrom = last ? new Date(Date.parse(`${last.written}T00:00:00Z`) + lim.tuneRepeatWeeks * 7 * 86400000).toISOString().slice(0, 10) : null;
    return {
      route: p.route,
      url: p.url ?? null,
      title: p.title ?? null,
      h1: p.h1 ?? null,
      description: p.description ?? null,
      links: (p.links || []).filter((l) => l !== p.route),
      linkedFrom: pages.filter((o) => o.route !== p.route && (o.links || []).includes(p.route)).map((o) => o.route),
      numbers: numbers.get(p.route) ?? null,
      searches: searches.get(p.route) || [],
      brief: brief?.slug ?? null,
      tuned: last ? { on: last.written, kind: last.kind, again: nextFrom > today ? nextFrom : 'now' } : null,
      signals: nextFrom && nextFrom > today ? [] : signals,
    };
  });
}

/**
 * The run's picks' problems, one line each. `picks` [{ route, kind }]; `evidence` the
 * week's pages as `pageEvidence` gave them.
 */
export function checkPicks(picks, evidence, { max = DEFAULTS.maxTuningPerWeek, writtenThisWeek = 0 } = {}) {
  const errors = [];
  if (!Array.isArray(picks)) return ['the picks are a JSON list of {"route", "kind"}'];
  if (picks.length + writtenThisWeek > max) errors.push(`${picks.length} pick(s) and ${writtenThisWeek} brief(s) written this week; a week takes ${max} fixes at most`);
  const seen = new Set();
  for (const [i, p] of picks.entries()) {
    const at = `pick ${i + 1}`;
    if (!TUNING_KINDS.includes(p.kind)) {
      errors.push(`${at}: "${p.kind}" is none of ${TUNING_KINDS.join(', ')}`);
      continue;
    }
    const page = evidence.find((e) => e.route === p.route);
    if (!page) errors.push(`${at}: ${p.route} is not a page of the site`);
    else if (page.tuned && page.tuned.again !== 'now' && p.kind !== 'update') errors.push(`${at}: ${p.route} was tuned on ${page.tuned.on}; it may be tuned again from ${page.tuned.again}`);
    // A split is fixed by one of the fixes that exist: links, an update, or a retire (merge and redirect).
    else if (!page.signals.some((s) => s.kind === p.kind || (s.kind === 'split' && p.kind === 'retire')) && p.kind !== 'links' && p.kind !== 'update') errors.push(`${at}: the week's evidence gives ${p.route} no reason to ${p.kind === 'title' ? 'change its title' : p.kind}`);
    // An update to what a page says may go beside one other fix; two of either kind may not.
    const key = `${p.route}|${p.kind === 'update' ? 'update' : 'fix'}`;
    if (seen.has(key)) errors.push(`${at}: ${p.route} is picked twice; a page takes one fix at a time`);
    seen.add(key);
  }
  return errors;
}

/**
 * A fix's numbers before it went live and after: the `n` search weeks before the week
 * it was first seen live, and the `n` from that week on (final weeks only). `byWeek`
 * maps a week to its search.json. Returns { before, after, state: 'too early' |
 * 'noise' | 'up' | 'down' | 'no numbers before' }.
 */
export function beforeAfter(byWeek, urls, liveWeek, lastFinal, { n = DEFAULTS.tuneWeeks, noise = DEFAULTS.tuneNoiseClicks } = {}) {
  const span = (from, k) => Array.from({ length: k }, (_, i) => shiftWeek(from, i));
  const beforeIds = span(shiftWeek(liveWeek, -n), n).filter((w) => byWeek.get(w));
  const afterIds = span(liveWeek, n).filter((w) => w <= lastFinal && byWeek.get(w));
  const before = beforeIds.length ? pageNumbers(beforeIds.map((w) => byWeek.get(w)), urls) : null;
  const after = afterIds.length ? pageNumbers(afterIds.map((w) => byWeek.get(w)), urls) : null;
  let state;
  if (afterIds.length < n) state = 'too early';
  else if (!before || beforeIds.length < n) state = 'no numbers before';
  else if (Math.abs(after.clicks - before.clicks) < noise) state = 'noise';
  else state = after.clicks > before.clicks ? 'up' : 'down';
  return { before, after, weeksAfter: afterIds.length, state };
}
