/**
 * The pure half of `discovery-harness history`: what the weekly run has to do this
 * week, from what the history holds.
 */
import { lastFinalSearchWeek, shiftWeek, weekOf, weeksBetween } from '../../lib/weeks.mjs';
import { weeksToFetch } from '../search-data/searchDataLib.mjs';

/**
 * { week, lastFinalSearchWeek, searchDue: [weeks], indexDue, aiDue, reportDue, baseline,
 *   missedAiWeeks: [weeks] } — `missedAiWeeks` are the weeks since the baseline with no
 *   AI check, which cannot be taken any more.
 */
export function dueStatus({ inventory, today, lagDays, backfill, baseline, hasReport, searchConnected, hasCompetitorRecords = false, hasApp = false, hasWatchList = false, hasSite = false, hasFactAnswers = false }) {
  const week = weekOf(today);
  const lastFinal = lastFinalSearchWeek(today, lagDays);
  const here = inventory.find((w) => w.week === week);
  const searchDue = searchConnected ? weeksToFetch({ inventory, lastFinal, backfill }) : [];
  const aiWeeks = new Set(inventory.filter((w) => w.ai).map((w) => w.week));
  const missedAiWeeks = baseline ? weeksBetween(shiftWeek(baseline.week, 1), shiftWeek(week, -1)).filter((w) => !aiWeeks.has(w)) : [];
  return {
    today,
    week,
    lastFinalSearchWeek: lastFinal,
    searchDue,
    // index-status also checks, once a week, whether AI crawlers may read the site (access.json).
    indexDue: (searchConnected && !here?.index) || (hasSite && !here?.access),
    aiDue: !here?.ai,
    candidatesDue: !here?.candidates,
    placesDue: !here?.places,
    tuningDue: !here?.tuning,
    competitorsDue: hasCompetitorRecords && !here?.competitors,
    changesDue: hasApp && !here?.changes,
    watchDue: hasWatchList && !here?.watch,
    // The fact questions were answered this week and their claims not judged yet.
    factsDue: hasFactAnswers && !here?.facts,
    watchListDue: !hasWatchList,
    reportDue: !hasReport,
    baseline,
    missedAiWeeks,
  };
}
