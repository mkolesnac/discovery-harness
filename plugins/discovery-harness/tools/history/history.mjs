#!/usr/bin/env node
/**
 * history — what the weekly run has to do this ISO week, and what the history holds.
 *
 *   discovery-harness history [--json]
 *
 * Says which weeks of search data are due (fetched by `search-data`), whether this
 * week's index status (`index-status`), AI check (`ai-check`) and report (`report`) are
 * still to take, whether the competitor records' pages are due a re-read
 * (`competitors check`, only where a record exists), which week is the baseline, and which weeks since the baseline have no
 * AI check (those cannot be taken any more). Search and index status are due only
 * where the settings name a Search Console property and its key file is in place. The weekly skill runs it first.
 *
 * Exit 0 · 2 used wrongly · 3 no settings file.
 *
 * Tested by `history.test.mjs`.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { DEFAULTS } from '../../lib/defaults.mjs';
import { UsageError } from '../../lib/errors.mjs';
import { inventory, readBaseline } from '../../lib/history.mjs';
import { config, parseFlags, runMain, todayFrom } from '../../lib/tool.mjs';
import { weekOf } from '../../lib/weeks.mjs';
import { listRecords } from '../competitors/competitorsStore.mjs';
import { dueStatus } from './historyLib.mjs';

async function main() {
  const { flags, positional } = parseFlags(process.argv.slice(2), { json: 'bool' });
  if (positional.length) throw new UsageError(`unexpected argument "${positional[0]}"`);
  const cfg = config();
  const today = todayFrom();
  const status = dueStatus({
    inventory: inventory(cfg.historyDir),
    today,
    lagDays: DEFAULTS.searchLagDays,
    backfill: DEFAULTS.backfillWeeks,
    baseline: readBaseline(cfg.historyDir),
    hasReport: existsSync(join(cfg.historyDir, weekOf(today), 'report.md')),
    searchConnected: cfg.searchConnected,
    hasCompetitorRecords: listRecords(cfg.projectRoot).length > 0,
    hasApp: !!cfg.appRoot,
  });
  if (flags.json) {
    console.log(JSON.stringify(status, null, 2));
    return 0;
  }
  const yes = (b) => (b ? 'due' : 'done');
  console.log(
    [
      `week ${status.week} (today ${today})`,
      `search data: ${status.searchDue.length ? `${status.searchDue.length} week(s) due, ${status.searchDue[0]} to ${status.searchDue.at(-1)}` : 'nothing due'}`,
      `index status: ${yes(status.indexDue)}`,
      `AI check: ${yes(status.aiDue)}`,
      `page suggestions: ${yes(status.candidatesDue)}`,
      `places worth a mention: ${yes(status.placesDue)}`,
      `pages worth a fix: ${yes(status.tuningDue)}`,
      `competitors' pages: ${status.competitorsDue ? 'due' : 'done, or no record yet'}`,
      `app changes: ${status.changesDue ? 'due' : cfg.appRoot ? 'done' : 'no app source set'}`,
      `report: ${yes(status.reportDue)}`,
      `baseline: ${status.baseline ? status.baseline.week : 'not taken yet'}`,
      ...(status.missedAiWeeks.length ? [`weeks with no AI check: ${status.missedAiWeeks.join(', ')}`] : []),
    ].join('\n'),
  );
  return 0;
}

runMain('history', main);
