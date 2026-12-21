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
 * Before that, once a week (and again with --force), it checks whether the crawlers
 * behind AI search may read the site (`CRAWLERS` in lib/defaults.mjs): the live
 * robots.txt, or before launch the one in the site's source folder, read for the
 * homepage and every page with a brief, its Content-Signal lines included; and, on the
 * live site, each such page's served HTML before any JavaScript runs (its words, title,
 * main heading, the brief's own lines, a "noindex", a canonical naming another page,
 * and what the brief asked whoever builds the site for: its title and the Article
 * structured data with the author and both dates). It fetches as itself, never posing as a crawler, so a firewall
 * that turns only the real crawlers away is not seen. Writes
 * <history>/<this week>/access.json; changes nothing on the site.
 *
 * A project with no public address or no property yet has no index status to take: it
 * says so, after the crawler check.
 *
 * Exit 0 done (or already taken this week, or nothing to check) · 1 no sitemap, or Search Console failed ·
 * 2 used wrongly · 3 no settings file.
 *
 * Tested by `index-status.test.mjs`.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { client } from '../../lib/apis/searchConsole.mjs';
import { resolveSite } from '../../lib/config.mjs';
import { accessWarnings, crawlerAccess, rawPage } from '../../lib/crawlers.mjs';
import { CRAWLERS, DEFAULTS } from '../../lib/defaults.mjs';
import { request } from '../../lib/net.mjs';
import { listBriefs } from '../brief/briefStore.mjs';
import { HarnessError, UsageError } from '../../lib/errors.mjs';
import { filePath, writeWeek } from '../../lib/history.mjs';
import { sitemapUrls } from '../../lib/sitePages.mjs';
import { config, parseFlags, runMain, todayFrom } from '../../lib/tool.mjs';
import { weekOf } from '../../lib/weeks.mjs';
import { indexRecord } from './indexStatusLib.mjs';

/** A served page's HTML and its X-Robots-Tag header, or nulls where it could not be read. */
async function served(url) {
  try {
    const res = await request({ url });
    return res.status === 200 ? { html: res.text, robotsTag: res.robotsTag ?? null } : { html: null, robotsTag: null };
  } catch (err) {
    if (err instanceof HarnessError) return { html: null, robotsTag: null };
    throw err;
  }
}

/** The robots.txt in the site's source folder (its root, or a public or static folder within three levels), or null. */
function sourceRobots(root) {
  if (!root || !existsSync(root)) return null;
  const walk = (dir, depth) => {
    const here = join(dir, 'robots.txt');
    if (existsSync(here)) return here;
    if (depth >= 3) return null;
    for (const n of readdirSync(dir).sort()) {
      if (n.startsWith('.') || n === 'node_modules') continue;
      const full = join(dir, n);
      if (statSync(full).isDirectory()) {
        const found = walk(full, depth + 1);
        if (found) return found;
      }
    }
    return null;
  };
  const p = walk(root, 0);
  return p ? { text: readFileSync(p, 'utf8'), from: p } : null;
}

/** Whether the crawlers behind AI search may read the site: access.json. */
async function takeAccess(cfg, week, today) {
  const briefs = listBriefs(cfg.projectRoot);
  const routes = ['/', ...new Set(briefs.map((b) => b.route).filter((r) => r && r !== '/'))];
  let robots = null;
  let from;
  if (cfg.siteUrl) {
    const r = await served(`${cfg.siteUrl.replace(/\/+$/, '')}/robots.txt`);
    robots = r.html;
    from = 'the live site';
  } else {
    const src = sourceRobots(resolveSite(cfg).root);
    robots = src?.text ?? null;
    from = src ? 'the source folder' : 'nowhere: the site has no robots.txt yet';
  }
  const crawlers = crawlerAccess(robots ?? '', routes, CRAWLERS);
  const pages = [];
  if (cfg.siteUrl) {
    for (const b of briefs.filter((x) => x.route)) {
      const url = `${cfg.siteUrl.replace(/\/+$/, '')}${b.route}`;
      const { html, robotsTag } = await served(url);
      if (html !== null) pages.push(rawPage(b.route, html, b, { robotsTag, url }));
    }
  }
  const record = { week, takenAt: today, robotsFrom: from, robots: robots !== null, routes, crawlers, pages, warnings: accessWarnings({ crawlers, pages, minWords: DEFAULTS.rawMinWords }) };
  writeWeek(cfg.historyDir, week, 'access', record);
  return record;
}

async function main() {
  const { flags, positional } = parseFlags(process.argv.slice(2), { force: 'bool', json: 'bool' });
  if (positional.length) throw new UsageError(`unexpected argument "${positional[0]}"`);
  const cfg = config();
  const today = todayFrom();
  const week = weekOf(today);
  if ((cfg.siteUrl || cfg.siteRoot) && (flags.force || !existsSync(filePath(cfg.historyDir, week, 'access')))) {
    const access = await takeAccess(cfg, week, today);
    if (!flags.json) console.log(`AI crawlers: ${access.warnings.length ? `${access.warnings.length} warning(s)` : 'may read the site'}${access.robots ? '' : ' (no robots.txt)'}`);
  }
  if (!cfg.siteUrl || !cfg.searchConsole.property) {
    console.log('index status: the site has no public address in Search Console yet, nothing to check');
    return 0;
  }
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
