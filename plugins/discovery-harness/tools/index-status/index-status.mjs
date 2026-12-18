#!/usr/bin/env node
/**
 * index-status — records whether Google has indexed each page of the site, and why
 * not where it has not.
 *
 *   discovery-harness index-status [--force] [--json]
 *
 * Reads the sitemaps the live site's robots.txt names (else /sitemap.xml, then
 * /sitemap-index.xml), follows a sitemap index one level, and asks Search Console's
 * URL Inspection API about each page, `indexMaxPages` at most. Search Console has no
 * API for its „Pages not indexed" report as a whole; this is how a project gets it.
 * Writes <history>/<this week>/index.json once a week; --force takes it again.
 *
 * A project with no public address or no property yet has nothing to check: it says so.
 *
 * Exit 0 done (or already taken this week, or nothing to check) · 1 no sitemap, or Search Console failed ·
 * 2 used wrongly · 3 no settings file.
 *
 * Tested by `index-status.test.mjs`.
 */
import { existsSync } from 'node:fs';

import { client } from '../../lib/apis/searchConsole.mjs';
import { DEFAULTS } from '../../lib/defaults.mjs';
import { HarnessError, UsageError } from '../../lib/errors.mjs';
import { filePath, writeWeek } from '../../lib/history.mjs';
import { sitemapUrls } from '../../lib/sitePages.mjs';
import { config, parseFlags, runMain, todayFrom } from '../../lib/tool.mjs';
import { weekOf } from '../../lib/weeks.mjs';
import { indexRecord } from './indexStatusLib.mjs';

async function main() {
  const { flags, positional } = parseFlags(process.argv.slice(2), { force: 'bool', json: 'bool' });
  if (positional.length) throw new UsageError(`unexpected argument "${positional[0]}"`);
  const cfg = config();
  if (!cfg.siteUrl || !cfg.searchConsole.property) {
    console.log('index status: the site has no public address in Search Console yet, nothing to check');
    return 0;
  }
  const today = todayFrom();
  const week = weekOf(today);
  if (!flags.force && existsSync(filePath(cfg.historyDir, week, 'index'))) {
    console.log(`index status: already taken in ${week}`);
    return 0;
  }
  if (cfg.searchConsoleKey.state !== 'ok') throw new HarnessError(`the Search Console key file is ${cfg.searchConsoleKey.state} (${cfg.searchConsoleKey.path})`);

  const { sitemaps, urls, looked } = await sitemapUrls(cfg.siteUrl);
  if (!sitemaps.length) throw new HarnessError(`the site has no sitemap Google could read (looked at ${looked.join(', ')}): its sitemap is the site builder's to make`);

  const all = urls;
  const list = all.slice(0, DEFAULTS.indexMaxPages);
  const sc = client({ keyPath: cfg.searchConsoleKeyPath });
  const pages = [];
  const errors = [];
  for (const url of list) {
    try {
      pages.push({ url, ...(await sc.inspect(cfg.searchConsole.property, url)) });
    } catch (err) {
      if (!(err instanceof HarnessError)) throw err;
      errors.push({ url, error: err.message });
      if (/said no|refused/.test(err.message)) throw err;
    }
  }
  const record = indexRecord({ week, takenAt: today, property: cfg.searchConsole.property, sitemaps, pages, errors, capped: all.length > list.length ? all.length : null });
  writeWeek(cfg.historyDir, week, 'index', record);
  if (flags.json) console.log(JSON.stringify(record.counts));
  else console.log(`index status ${week}: ${record.counts.indexed} of ${record.counts.pages} pages in Google${errors.length ? `, ${errors.length} could not be checked` : ''}`);
  return 0;
}

runMain('index-status', main);
