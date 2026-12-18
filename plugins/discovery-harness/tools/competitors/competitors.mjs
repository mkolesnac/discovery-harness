#!/usr/bin/env node
/**
 * competitors — the competitor records (part 4; lib/competitor.mjs says their form and
 * rules) and the weekly watch of the pages they rest on.
 *
 *   discovery-harness competitors show [--json]
 *       every record: its lines, each with its page, the date it was read, its age in
 *       days and what the newest check found (holds, changed, gone); the watched
 *       competitors with no record yet; how many records there may be
 *   discovery-harness competitors write [--date <YYYY-MM-DD>] [--fetch] < record.json
 *       writes or replaces discovery/competitors/<slug>.md from a JSON object: {"name",
 *       "site", "lines": [{"section", "text", "source": {"url", "read"}}]}; refuses a
 *       record that breaks a rule, naming each; with --fetch, every page must also
 *       answer and hold its lines' numbers
 *   discovery-harness competitors check [--date <YYYY-MM-DD>]
 *       reads every page the records rest on, once each, and records for each line
 *       whether it holds, changed (a number is gone) or is gone (the page does not
 *       answer), and whether the page's text moved since the last check; writes
 *       <history>/<this week>/competitors.json; does nothing where there is no record
 *   discovery-harness competitors named [--json]
 *       the products the answers of the last `placesWeeks` weeks name and cite a site
 *       of their own for, that are neither the product nor watched, most named first
 *
 * Exit 0 · 1 a rule broken · 2 used wrongly · 3 no settings file.
 *
 * Tested by `competitors.test.mjs`.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { checkRecord, competitorSlug, formatRecord, lineStates } from '../../lib/competitor.mjs';
import { DEFAULTS } from '../../lib/defaults.mjs';
import { HarnessError, UsageError } from '../../lib/errors.mjs';
import { listWeeks, readWeek, writeWeek } from '../../lib/history.mjs';
import { readSource, sourceProblems } from '../../lib/sources.mjs';
import { config, parseFlags, runMain, todayFrom } from '../../lib/tool.mjs';
import { shiftWeek, weekOf } from '../../lib/weeks.mjs';
import { readAnswers } from '../ai-check/answers.mjs';
import { scoringContext } from '../ai-check/aiCheckLib.mjs';
import { competitorsDir, listRecords, newestCheck } from './competitorsStore.mjs';
import { linesWithState, namedNotWatched } from './competitorsLib.mjs';

const readStdin = async () => {
  let s = '';
  for await (const chunk of process.stdin) s += chunk;
  return s;
};

async function main() {
  const [sub, ...rest] = process.argv.slice(2);
  const { flags, positional } = parseFlags(rest, { json: 'bool', date: 'string', fetch: 'bool' });
  if (positional.length) throw new UsageError(`unexpected argument "${positional[0]}"`);
  const cfg = config();
  const today = flags.date ?? todayFrom();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) throw new UsageError('--date takes YYYY-MM-DD');
  const week = weekOf(today);
  const records = listRecords(cfg.projectRoot);

  if (sub === 'write') {
    let r;
    try {
      r = JSON.parse(await readStdin());
    } catch {
      throw new UsageError('competitors write: stdin is not JSON');
    }
    const errors = checkRecord(r, {
      watched: cfg.competitors,
      ownDomains: scoringContext(cfg).domains,
      today,
      records: records.map((x) => x.slug),
      maxRecords: DEFAULTS.maxCompetitorRecords,
    });
    if (!errors.length && flags.fetch) errors.push(...(await sourceProblems(r.lines.map((l) => ({ text: l.text, source: l.source })))));
    if (errors.length) throw new HarnessError('the record was not written:', { details: errors });
    const slug = competitorSlug(r.name);
    const since = records.find((x) => x.slug === slug)?.since ?? today;
    const name = cfg.competitors.find((c) => c.name.toLowerCase() === r.name.trim().toLowerCase()).name;
    mkdirSync(competitorsDir(cfg.projectRoot), { recursive: true });
    const path = join(competitorsDir(cfg.projectRoot), `${slug}.md`);
    writeFileSync(path, formatRecord({ ...r, name }, { since, written: today }));
    console.log(`wrote the record of ${name} (${relative(cfg.projectRoot, path)}), ${r.lines.length} line(s)`);
    return 0;
  }

  if (sub === 'check') {
    if (!records.length) {
      console.log('no competitor record yet: nothing to check');
      return 0;
    }
    const prev = newestCheck(cfg.historyDir, shiftWeek(week, -1));
    const prevHashes = Object.fromEntries((prev?.pages || []).filter((p) => p.hash).map((p) => [p.url, p.hash]));
    const urls = [...new Set(records.flatMap((r) => r.lines.map((l) => l.source.url)))];
    const pages = new Map();
    for (const url of urls) pages.set(url, await readSource(url));
    const lines = records.flatMap((r) => lineStates(r.slug, r, pages, prevHashes));
    writeWeek(cfg.historyDir, week, 'competitors', {
      week,
      checkedAt: today,
      pages: [...pages.values()].map((p) => ({ url: p.url, status: p.status, error: p.error, hash: p.hash, changedSinceLastCheck: prevHashes[p.url] && p.hash ? prevHashes[p.url] !== p.hash : null })),
      lines,
    });
    const count = (s) => lines.filter((l) => l.state === s).length;
    console.log(`checked ${urls.length} page(s) for ${records.length} competitor(s): ${count('holds')} line(s) hold, ${count('changed')} changed, ${count('gone')} gone`);
    return 0;
  }

  if (sub === 'named') {
    const weeks = listWeeks(cfg.historyDir).filter((w) => w <= week && readWeek(cfg.historyDir, w, 'ai')).slice(-DEFAULTS.placesWeeks);
    const sc = scoringContext(cfg);
    const out = namedNotWatched(weeks.flatMap((w) => readAnswers(cfg.historyDir, w)), { names: sc.names, competitors: sc.competitors, ownDomains: sc.domains, inflect: sc.inflect });
    if (flags.json) console.log(JSON.stringify({ fromWeeks: weeks, named: out }, null, 2));
    else console.log(out.length ? out.map((n) => `${n.name} (${n.domain}): ${n.answers} answer(s), ${n.assistants.join(', ')}`).join('\n') : 'no product named that is not watched');
    return 0;
  }

  if (sub === 'show') {
    const check = newestCheck(cfg.historyDir, week);
    const out = {
      max: DEFAULTS.maxCompetitorRecords,
      lineMaxDays: DEFAULTS.competitorLineMaxDays,
      checked: check?.checkedAt ?? null,
      records: records.map((r) => ({ name: r.name, slug: r.slug, site: r.site, since: r.since, written: r.written, lines: linesWithState(r, check, today) })),
      withoutRecord: cfg.competitors.filter((c) => !records.some((r) => r.slug === competitorSlug(c.name))).map((c) => c.name),
    };
    if (flags.json) console.log(JSON.stringify(out, null, 2));
    else {
      const L = [];
      for (const r of out.records) {
        L.push(`${r.name} (${r.site}), written ${r.written}`);
        for (const l of r.lines) L.push(`  ${l.section}: ${l.text} [${l.url}, read ${l.read}, ${l.ageDays} days; ${l.state}]`);
      }
      if (out.withoutRecord.length) L.push(`no record yet: ${out.withoutRecord.join(', ')}`);
      console.log(L.length ? L.join('\n') : 'no competitors watched');
    }
    return 0;
  }

  throw new UsageError('competitors takes show, write, check or named');
}

runMain('competitors', main);
