#!/usr/bin/env node
/**
 * watch — the watch list (lib/watch.mjs says its form and rules): the regulators,
 * official journals, release feeds and news of the product's field the weekly run
 * reads, and what each published since the last run.
 *
 *   discovery-harness watch evidence [--json]
 *       what a first draft of the list is made from: the product, its regions and
 *       language, the product record's sections and buyers, the app's dependencies, the
 *       list as it stands with its problems against the regions, the kinds and the most
 *       sources a list holds
 *   discovery-harness watch write [--date <YYYY-MM-DD>] [--fetch] < list.json
 *       writes discovery/watch.md from {"sources": [{"kind", "region", "name",
 *       "address", "why"}]}: a source already listed keeps its id; refuses a list that
 *       breaks a rule, naming each; with --fetch, every address must also answer and
 *       show items (a feed's entries or a news page's headlines)
 *   discovery-harness watch check [--date <YYYY-MM-DD>]
 *       reads every source in the regions once, and records in
 *       <history>/<this week>/watch.json what each published since the last check (the
 *       first check of a source only notes what is there); reads the page of each new
 *       item from a regulator or a journal (`watchItemReads` a week) for the dates it
 *       sets, and marks one setting a date within `watchUrgentDays` days urgent; reads
 *       again the official text each published explainer rests on, and records whether
 *       it changed since its run read it
 *   discovery-harness watch save < verdicts.json
 *       the run's verdict on each new item: [{"item", "verdict" (explainer, tutorial,
 *       update, question, none), "note", "question" (a tutorial's question id, or a
 *       proposed question's text), "route" (the page an update changes)}]
 *   discovery-harness watch show [--json]
 *       the list, each source with what its last check found, and this week's items
 *       with their verdicts
 *
 * Exit 0 · 1 a rule broken or no list yet · 2 used wrongly · 3 no settings file.
 *
 * Tested by `watch.test.mjs`.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

import { resolveApp } from '../../lib/config.mjs';
import { DEFAULTS, WATCH_KINDS, WATCH_VERDICTS } from '../../lib/defaults.mjs';
import { HarnessError, UsageError } from '../../lib/errors.mjs';
import { readWeek, writeJson, writeWeek } from '../../lib/history.mjs';
import { request } from '../../lib/net.mjs';
import { parseQuestions } from '../../lib/questions.mjs';
import { readRecord } from '../../lib/records.mjs';
import { readSource } from '../../lib/sources.mjs';
import { config, parseFlags, runMain, todayFrom } from '../../lib/tool.mjs';
import { weekOf } from '../../lib/weeks.mjs';
import { checkWatch, datesIn, feedItems, formatWatch, inRegions, nextWatch, parseWatch, regionProblem, setsDates, upcoming } from '../../lib/watch.mjs';
import { listBriefs } from '../brief/briefStore.mjs';
import { listAttempts } from '../research/researchRun.mjs';
import { listProtocols } from '../research/researchStore.mjs';
import { checkVerdicts, explainerTexts, mergeWeek, newItems } from './watchLib.mjs';

const readStdin = async () => {
  let s = '';
  for await (const chunk of process.stdin) s += chunk;
  return s;
};

const listPath = (cfg) => resolve(cfg.projectRoot, DEFAULTS.watchPath);
const seenPath = (cfg) => join(cfg.stateDir, DEFAULTS.watchStatePath, 'seen.json');
const readList = (cfg) => (existsSync(listPath(cfg)) ? parseWatch(readFileSync(listPath(cfg), 'utf8')) : null);
const readSeen = (cfg) => (existsSync(seenPath(cfg)) ? JSON.parse(readFileSync(seenPath(cfg), 'utf8')) : { sources: {} });

/** A source fetched: { status, error, items }. */
async function fetchSource(address) {
  let res;
  try {
    res = await request({ url: address });
  } catch (err) {
    if (!(err instanceof HarnessError)) throw err;
    return { status: null, error: err.message, items: [] };
  }
  if (res.status !== 200) return { status: res.status, error: `it answers ${res.status}`, items: [] };
  return { status: 200, error: null, items: feedItems(res.text, address) };
}

/** The app's own dependencies, by name, from its package.json: the tools whose releases may matter. */
function dependencies(cfg) {
  const root = resolveApp(cfg);
  const p = root && join(root, 'package.json');
  if (!p || !existsSync(p)) return [];
  try {
    const pkg = JSON.parse(readFileSync(p, 'utf8'));
    return Object.keys({ ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) }).slice(0, 40);
  } catch {
    return [];
  }
}

async function main() {
  const [sub, ...rest] = process.argv.slice(2);
  const { flags, positional } = parseFlags(rest, { json: 'bool', date: 'string', fetch: 'bool' });
  if (positional.length) throw new UsageError(`unexpected argument "${positional[0]}"`);
  const cfg = config();
  const today = flags.date ?? todayFrom();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) throw new UsageError('--date takes YYYY-MM-DD');
  const week = weekOf(today);
  const regions = cfg.regions ?? null;
  const current = readList(cfg);

  if (sub === 'evidence') {
    const record = readRecord(resolve(cfg.projectRoot, cfg.productRecord));
    const recordText = existsSync(resolve(cfg.projectRoot, cfg.productRecord)) ? readFileSync(resolve(cfg.projectRoot, cfg.productRecord), 'utf8') : '';
    const out = {
      product: cfg.product.name,
      regions,
      language: cfg.language,
      recordConfirmed: /Confirmed\s+(\d{4}-\d{2}-\d{2})/.exec(recordText)?.[1] ?? null,
      facts: record.facts,
      buyers: record.buyers,
      dependencies: dependencies(cfg),
      kinds: WATCH_KINDS,
      max: DEFAULTS.watchMaxSources,
      list: current,
      problems: current ? checkWatch(current, { regions, max: DEFAULTS.watchMaxSources }) : null,
    };
    if (flags.json) console.log(JSON.stringify(out, null, 2));
    else {
      console.log(
        [
          `${out.product}, regions ${regions ? regions.join(', ') : 'not set yet'}, language ${out.language}`,
          `product record confirmed ${out.recordConfirmed ?? 'on no date'}; buyers: ${(out.buyers || []).map((b) => b.name).join('; ') || 'none'}`,
          `the app depends on: ${out.dependencies.join(', ') || 'nothing read'}`,
          current ? `the list: version ${current.version}, confirmed ${current.confirmed}, ${current.sources.length} source(s)${out.problems.length ? `; problems: ${out.problems.join('; ')}` : ''}` : 'no watch list yet',
        ].join('\n'),
      );
    }
    return 0;
  }

  if (sub === 'write') {
    let input;
    try {
      input = JSON.parse(await readStdin());
    } catch {
      throw new UsageError('watch write: stdin is not JSON');
    }
    if (!Array.isArray(input?.sources)) throw new UsageError('watch write: stdin is {"sources": [{"kind", "region", "name", "address", "why"}]}');
    const next = nextWatch(current, input.sources);
    const list = { version: next.version, confirmed: today, sources: next.sources, retired: next.retired };
    const errors = checkWatch(list, { regions, max: DEFAULTS.watchMaxSources });
    if (!errors.length && flags.fetch) {
      for (const s of list.sources) {
        const got = await fetchSource(s.address);
        if (got.status !== 200) errors.push(`${s.id} (${s.address}): ${got.error}`);
        else if (!got.items.length) errors.push(`${s.id} (${s.address}): it shows no items; give its feed or the page that lists its news`);
      }
    }
    if (errors.length) throw new HarnessError('the watch list was not written:', { details: errors });
    const path = listPath(cfg);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, formatWatch({ product: cfg.product.name, ...list }));
    console.log(`wrote ${relative(cfg.projectRoot, path)}: version ${list.version}, ${list.sources.length} source(s)${next.changed ? '' : ' (unchanged)'}`);
    return 0;
  }

  if (!current) {
    if (sub === 'show' && flags.json) {
      console.log(JSON.stringify({ list: null, items: [] }, null, 2));
      return 0;
    }
    if (['check', 'save', 'show'].includes(sub)) throw new HarnessError(`there is no watch list yet (${DEFAULTS.watchPath}): the weekly run drafts it with the owner (discovery-harness watch evidence, then watch write)`);
  }

  if (sub === 'check') {
    const seen = readSeen(cfg);
    const sources = [];
    const items = [];
    const dropped = [];
    let reads = 0;
    for (const s of current.sources) {
      if (!inRegions(s, regions)) {
        dropped.push({ id: s.id, name: s.name, why: regionProblem(s, regions ?? []) ?? 'no regions are set' });
        continue;
      }
      const got = await fetchSource(s.address);
      if (got.status !== 200) {
        sources.push({ id: s.id, name: s.name, status: got.status, error: got.error, baseline: false, new: 0, more: 0 });
        continue;
      }
      const found = newItems(s, got.items, seen.sources[s.id], { max: DEFAULTS.watchItemsPerSource, keep: DEFAULTS.watchSeenKeep });
      seen.sources[s.id] = { address: s.address, checked: today, seen: found.seen };
      sources.push({ id: s.id, name: s.name, status: 200, error: null, baseline: found.baseline, shown: got.items.length, new: found.fresh.length, more: found.more });
      for (const i of found.fresh) {
        const item = { id: i.id, source: s.id, kind: s.kind, region: s.region, sourceName: s.name, title: i.title, url: i.url ?? null, published: i.published ?? null, summary: i.summary, dates: [], due: null, urgent: false, read: null };
        if (setsDates(s)) {
          let text = `${i.title} ${i.summary || ''}`;
          if (i.url && reads < DEFAULTS.watchItemReads) {
            reads += 1;
            const page = await readSource(i.url);
            item.read = page.status === 200 ? 'read' : page.error;
            if (page.text) text += ` ${page.text}`;
          }
          item.dates = upcoming(datesIn(text, cfg.language), today, DEFAULTS.watchUrgentDays);
          item.due = item.dates[0] ?? null;
          item.urgent = !!item.due;
        }
        items.push(item);
      }
    }
    // The official text each published explainer rests on, read again: a change proposes an update to its page.
    const texts = [];
    for (const t of explainerTexts(listProtocols(cfg.projectRoot), listBriefs(cfg.projectRoot), (slug) => listAttempts(cfg.stateDir, slug))) {
      const page = await readSource(t.url);
      texts.push({ ...t, status: page.status, error: page.error, changed: page.status === 200 ? page.hash !== t.hash : null });
    }
    const merged = mergeWeek(readWeek(cfg.historyDir, week, 'watch'), { week, checkedAt: today, listVersion: current.version, regions, sources, dropped, items, texts, verdicts: {} });
    writeWeek(cfg.historyDir, week, 'watch', merged);
    mkdirSync(dirname(seenPath(cfg)), { recursive: true });
    writeJson(seenPath(cfg), seen);
    const failed = sources.filter((s) => s.status !== 200).length;
    const base = sources.filter((s) => s.baseline).length;
    console.log(
      [
        `checked ${sources.length} source(s): ${items.length} new item(s), ${items.filter((i) => i.urgent).length} urgent`,
        ...(base ? [`${base} source(s) read for the first time: what they show now is noted, nothing counts as new`] : []),
        ...(failed ? [`${failed} source(s) did not answer: ${sources.filter((s) => s.status !== 200).map((s) => `${s.id} (${s.error})`).join(', ')}`] : []),
        ...(texts.length ? [`read again the official text of ${texts.length} explainer(s): ${texts.filter((t) => t.changed).length} changed${texts.some((t) => t.status !== 200) ? `, ${texts.filter((t) => t.status !== 200).length} did not answer` : ''}`] : []),
        ...(dropped.length ? [`left out, outside the regions: ${dropped.map((d) => d.id).join(', ')}`] : []),
      ].join('\n'),
    );
    return 0;
  }

  if (sub === 'save') {
    const w = readWeek(cfg.historyDir, week, 'watch');
    if (!w) throw new HarnessError('this week has no watch check yet: run watch check first');
    let verdicts;
    try {
      verdicts = JSON.parse(await readStdin());
    } catch {
      throw new UsageError('watch save: stdin is not JSON');
    }
    const questionIds = existsSync(cfg.questionsPath) ? parseQuestions(readFileSync(cfg.questionsPath, 'utf8')).questions.map((q) => q.id) : [];
    const errors = checkVerdicts(verdicts, { items: w.items, questionIds });
    if (errors.length) throw new HarnessError('the verdicts were not saved:', { details: errors });
    const add = Object.fromEntries(verdicts.map((v) => [v.item, { verdict: v.verdict, note: v.note.trim(), ...(v.question ? { question: v.question.trim() } : {}), ...(v.route ? { route: v.route } : {}) }]));
    writeWeek(cfg.historyDir, week, 'watch', { ...w, verdicts: { ...(w.verdicts || {}), ...add } });
    const count = (k) => verdicts.filter((v) => v.verdict === k).length;
    console.log(`saved ${verdicts.length} verdict(s): ${WATCH_VERDICTS.map((k) => `${count(k)} ${k}`).join(', ')}`);
    return 0;
  }

  if (sub === 'show') {
    const seen = readSeen(cfg);
    const w = readWeek(cfg.historyDir, week, 'watch');
    const out = {
      list: current,
      problems: checkWatch(current, { regions, max: DEFAULTS.watchMaxSources }),
      sources: current.sources.map((s) => ({ ...s, inRegions: inRegions(s, regions), lastChecked: seen.sources[s.id]?.checked ?? null, check: w?.sources.find((x) => x.id === s.id) ?? null })),
      items: (w?.items || []).map((i) => ({ ...i, verdict: w.verdicts?.[i.id] ?? null })),
    };
    if (flags.json) console.log(JSON.stringify(out, null, 2));
    else {
      const L = [`watch list version ${current.version}, confirmed ${current.confirmed}`];
      for (const s of out.sources) L.push(`${s.id} ${s.kind} ${s.region} ${s.name} (${s.address})${s.inRegions ? '' : ' [outside the regions]'}: ${s.check ? (s.check.status === 200 ? (s.check.baseline ? 'first read' : `${s.check.new} new`) : s.check.error) : s.lastChecked ? `last checked ${s.lastChecked}` : 'not checked yet'}`);
      for (const i of out.items) L.push(`  ${i.id}: ${i.title}${i.urgent ? ` [sets ${i.due}]` : ''}${i.verdict ? ` → ${i.verdict.verdict}` : ''}`);
      for (const p of out.problems) L.push(`problem: ${p}`);
      console.log(L.join('\n'));
    }
    return 0;
  }

  throw new UsageError('watch takes evidence, write, check, save or show');
}

runMain('watch', main);
