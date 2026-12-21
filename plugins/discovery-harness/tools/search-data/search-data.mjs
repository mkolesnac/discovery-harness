#!/usr/bin/env node
/**
 * search-data — fetches searches, pages and days from Google Search Console into the
 * history, one ISO week at a time.
 *
 *   discovery-harness search-data [--json]
 *       every week that is due: from the first week the history holds (or, on a first
 *       run, `backfillWeeks` weeks back) to the newest week that ended at least
 *       `searchLagDays` days ago, skipping weeks already held as final
 *   discovery-harness search-data --week <YYYY-Www> [--json]
 *       that week alone, fetched again
 *   discovery-harness search-data --properties [--json]
 *       the properties the service account sees, and its permission on each
 *
 * Also asks what Google's AI answers (AI Overviews and AI Mode) showed and sent, by day
 * and by page, for each week that ends on or after `generativeAiSince`; where that
 * request fails, the week keeps its error there and the rest is written as usual.
 *
 * Also reads Google Search's status dashboard once a run, and keeps with each week the
 * changes Google confirmed to its search that ran in it (`googleUpdates`: a core or
 * spam update, an issue with crawling, indexing or serving), or null where the
 * dashboard could not be read.
 *
 * Writes <history>/<week>/search.json (docs/settings.md → „The history"). Prints one
 * line per week fetched, or with --json the weeks' totals.
 *
 * A project whose settings name no property yet (a site not live) has nothing to fetch:
 * it says so and exits 0.
 *
 * Exit 0 done · 1 Search Console failed or the key file is missing · 2 used wrongly ·
 * 3 no settings file.
 *
 * Tested by `search-data.test.mjs`.
 */
import { client } from '../../lib/apis/searchConsole.mjs';
import { fetchIncidents, updatesIn } from '../../lib/apis/searchStatus.mjs';
import { DEFAULTS } from '../../lib/defaults.mjs';
import { HarnessError, UsageError } from '../../lib/errors.mjs';
import { inventory, writeWeek } from '../../lib/history.mjs';
import { config, parseFlags, runMain, todayFrom } from '../../lib/tool.mjs';
import { isWeek, lastFinalSearchWeek, weekRange } from '../../lib/weeks.mjs';
import { weekRecord, weeksToFetch } from './searchDataLib.mjs';

async function main() {
  const { flags, positional } = parseFlags(process.argv.slice(2), { week: 'string', properties: 'bool', json: 'bool' });
  if (positional.length) throw new UsageError(`unexpected argument "${positional[0]}"`);
  if (flags.week && !isWeek(flags.week)) throw new UsageError(`--week takes an ISO week such as 2026-W51 (got ${flags.week})`);
  const cfg = config();
  if (!flags.properties && !cfg.searchConsole.property) {
    console.log('search data: the site is not in Search Console yet, nothing to fetch');
    return 0;
  }
  if (cfg.searchConsoleKey.state !== 'ok') throw new HarnessError(`the Search Console key file is ${cfg.searchConsoleKey.state} (${cfg.searchConsoleKey.path})`);
  const sc = client({ keyPath: cfg.searchConsoleKeyPath });

  if (flags.properties) {
    const sites = await sc.sites();
    console.log(flags.json ? JSON.stringify(sites, null, 2) : sites.map((s) => `${s.property}  (${s.permission})`).join('\n') || 'no properties');
    return 0;
  }

  const today = todayFrom();
  const weeks = flags.week ? [flags.week] : weeksToFetch({ inventory: inventory(cfg.historyDir), lastFinal: lastFinalSearchWeek(today, DEFAULTS.searchLagDays), backfill: DEFAULTS.backfillWeeks });
  const property = cfg.searchConsole.property;
  const fetched = [];
  const incidents = weeks.length ? await fetchIncidents() : null;
  for (const week of weeks) {
    const { start, end } = weekRange(week);
    const range = { startDate: start, endDate: end, rowLimit: DEFAULTS.searchRowLimit };
    const days = await sc.analytics(property, { ...range, dimensions: ['date'] });
    const queries = await sc.analytics(property, { ...range, dimensions: ['query'] });
    const pages = await sc.analytics(property, { ...range, dimensions: ['page'] });
    const queryPages = await sc.analytics(property, { ...range, dimensions: ['query', 'page'] });
    let generativeAi = null;
    if (end >= DEFAULTS.generativeAiSince) {
      try {
        const aiRange = { ...range, scope: 'generativeAi' };
        generativeAi = { days: (await sc.analytics(property, { ...aiRange, dimensions: ['date'] })).rows, pages: (await sc.analytics(property, { ...aiRange, dimensions: ['page'] })).rows };
      } catch (err) {
        if (!(err instanceof HarnessError)) throw err;
        generativeAi = { error: err.message };
      }
    }
    const record = weekRecord({ week, property, days: days.rows, queries: queries.rows, pages: pages.rows, queryPages: queryPages.rows, generativeAi, googleUpdates: incidents ? updatesIn(incidents, start, end) : null, firstIncompleteDate: days.firstIncompleteDate, fetchedAt: today });
    writeWeek(cfg.historyDir, week, 'search', record);
    fetched.push(record);
  }
  if (flags.json) console.log(JSON.stringify(fetched.map((r) => ({ week: r.week, final: r.final, totals: r.totals })), null, 2));
  else if (!fetched.length) console.log('search data: nothing due');
  else for (const r of fetched) console.log(`${r.week}: ${r.totals.impressions} impressions, ${r.totals.clicks} clicks${r.final ? '' : ' (not final yet)'}`);
  return 0;
}

runMain('search-data', main);
