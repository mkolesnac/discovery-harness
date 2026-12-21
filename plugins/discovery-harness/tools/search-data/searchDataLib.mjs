/**
 * The pure half of `discovery-harness search-data`: which weeks to fetch, and one
 * week's Search Console rows turned into the history's search.json.
 */
import { shiftWeek, weekRange, weeksBetween } from '../../lib/weeks.mjs';

/**
 * The weeks to fetch, oldest first: every week from the start of the window to the
 * newest final week that the history lacks, or holds only as not final. The window
 * starts `backfill` weeks back from the newest final week when the history holds no
 * search week yet, else at the oldest week it holds.
 */
export function weeksToFetch({ inventory, lastFinal, backfill }) {
  const held = inventory.filter((w) => w.search);
  const from = held.length ? held[0].week : shiftWeek(lastFinal, -(backfill - 1));
  const byWeek = new Map(inventory.map((w) => [w.week, w]));
  return weeksBetween(from, lastFinal).filter((w) => !byWeek.get(w)?.searchFinal);
}

/** Totals over day rows: clicks and impressions summed, click rate from them, position weighted by impressions. */
export function totals(days) {
  const clicks = days.reduce((s, d) => s + d.clicks, 0);
  const impressions = days.reduce((s, d) => s + d.impressions, 0);
  const weighted = days.reduce((s, d) => s + (d.position ?? 0) * d.impressions, 0);
  return { clicks, impressions, ctr: impressions ? clicks / impressions : 0, position: impressions ? weighted / impressions : null };
}

const round = (n, places) => (n === null ? null : Number(n.toFixed(places)));
const tidy = (r) => ({ ...r, ctr: round(r.ctr, 4), position: round(r.position, 1) });
const byImpressions = (a, b) => b.impressions - a.impressions || b.clicks - a.clicks;

/**
 * What Google's AI answers showed and sent that week, from the generativeAi scope's day
 * and page rows: { totals, pages } (no position: Google gives none), null where the
 * week was not asked (before Google kept these numbers), or { error } where it failed.
 */
export function generativeAiRecord(ai) {
  if (!ai) return null;
  if (ai.error) return { error: ai.error };
  const drop = ({ position, ...r }) => ({ ...r, ctr: round(r.ctr, 4) });
  const { position, ...t } = totals(ai.days || []);
  return { totals: { ...t, ctr: round(t.ctr, 4) }, pages: (ai.pages || []).map(drop).sort(byImpressions) };
}

/** search.json for one week from its day, search and page rows, and what Google's AI answers sent (`generativeAi`). */
export function weekRecord({ week, property, days, queries, pages, queryPages = [], generativeAi = null, googleUpdates = null, firstIncompleteDate, fetchedAt }) {
  const { end } = weekRange(week);
  return {
    week,
    period: weekRange(week),
    property,
    fetchedAt,
    final: !firstIncompleteDate || firstIncompleteDate > end,
    firstIncompleteDate: firstIncompleteDate ?? null,
    totals: tidy(totals(days)),
    days: days.map(tidy).sort((a, b) => a.date.localeCompare(b.date)),
    queries: queries.map(tidy).sort(byImpressions),
    pages: pages.map(tidy).sort(byImpressions),
    queryPages: queryPages.map(tidy).sort(byImpressions),
    generativeAi: generativeAiRecord(generativeAi),
    googleUpdates,
  };
}
