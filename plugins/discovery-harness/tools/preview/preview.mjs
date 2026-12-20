#!/usr/bin/env node
/**
 * preview — a dry run of which pages the weekly run would consider for the site, for an
 * owner who wants to see the topics before anything is drafted. Writes nothing: no
 * settings, no record, no history, no branch; it asks no assistant and needs no key.
 *
 *   discovery-harness preview [--json]
 *       what `/discovery-harness:preview` judges the topics from, as JSON with --json:
 *       where the settings come from (the settings file, or worked out as `setup
 *       --dry-run` would where there is none) and what setup would still ask; the
 *       buyers' language, market and regions, and the articles folder; the product
 *       record as read (its name, sections and buyers), or that there is none yet; the
 *       question set with what the newest AI check says of each question, or null; the
 *       newest final week's searches; the site's pages (from the live site, or before
 *       launch from its source folder); the briefs, research protocols, competitors and
 *       watch list already kept; the ceiling on new pages and how much of it is left;
 *       the bar a new page's evidence must pass; the research kinds; and what a real
 *       run's new page waits on now (`waitsOn`)
 *
 * Without --json it prints a few lines saying the same in short.
 *
 * Exit 0 done · 2 used wrongly.
 *
 * Tested by `preview.test.mjs`.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { readSettings } from '../../lib/config.mjs';
import { COMPARISON_KINDS, DEFAULTS, QUESTION_KINDS, RESEARCH_KINDS } from '../../lib/defaults.mjs';
import { UsageError } from '../../lib/errors.mjs';
import { listWeeks, readWeek } from '../../lib/history.mjs';
import { searchConsoleKeyStatus } from '../../lib/keys.mjs';
import { projectContext } from '../../lib/projectRoot.mjs';
import { parseQuestions } from '../../lib/questions.mjs';
import { readRecord } from '../../lib/records.mjs';
import { detectSettings } from '../../lib/setup.mjs';
import { livePages, sourcePages } from '../../lib/sitePages.mjs';
import { PLUGIN_ROOT, parseFlags, runMain, todayFrom } from '../../lib/tool.mjs';
import { parseWatch } from '../../lib/watch.mjs';
import { lastFinalSearchWeek, weekOf } from '../../lib/weeks.mjs';
import { heldPages, listBriefs, windowOf, writtenInWindow } from '../brief/briefStore.mjs';
import { listRecords } from '../competitors/competitorsStore.mjs';
import { listProtocols, pagesTaken } from '../research/researchStore.mjs';
import { questionsOf, previewText, searchesOf, waitsOn } from './previewLib.mjs';

function newest(historyDir, kind, upTo) {
  for (const w of listWeeks(historyDir).reverse()) if (w <= upTo) {
    const v = readWeek(historyDir, w, kind);
    if (v) return v;
  }
  return null;
}

async function main() {
  const { flags, positional } = parseFlags(process.argv.slice(2), { json: 'bool' });
  if (positional.length) throw new UsageError(`preview takes no argument ("${positional[0]}"): it only reads`);
  const ctx = projectContext();
  const today = todayFrom();
  const week = weekOf(today);

  const got = readSettings(ctx.settingsPath, PLUGIN_ROOT);
  const detected = got.state === 'ok' ? null : await detectSettings({ ctx, env: process.env, pluginRoot: PLUGIN_ROOT });
  const s = got.state === 'ok' ? got.settings : detected.settings;
  const cfg = { ...ctx, ...s };

  const recordPath = resolve(ctx.projectRoot, s.productRecord ?? DEFAULTS.productPath);
  const record = readRecord(recordPath);
  const questionsPath = resolve(ctx.projectRoot, s.questions ?? DEFAULTS.questionsPath);
  const set = existsSync(questionsPath) ? parseQuestions(readFileSync(questionsPath, 'utf8')) : null;
  const ai = newest(ctx.historyDir, 'ai', week);
  const search = newest(ctx.historyDir, 'search', lastFinalSearchWeek(today, DEFAULTS.searchLagDays));
  const siteRoot = s.siteRoot ? resolve(ctx.projectRoot, s.siteRoot) : null;
  const pages = s.siteUrl ? await livePages(s.siteUrl, DEFAULTS.indexMaxPages) : siteRoot ? sourcePages(siteRoot, DEFAULTS.indexMaxPages) : [];
  const briefs = listBriefs(ctx.projectRoot);
  const protocols = listProtocols(ctx.projectRoot);
  const watchPath = resolve(ctx.projectRoot, DEFAULTS.watchPath);
  const watch = existsSync(watchPath) ? parseWatch(readFileSync(watchPath, 'utf8')) : null;
  const held = heldPages(cfg, briefs, today);
  const left = Math.max(0, DEFAULTS.maxNewPages - pagesTaken(briefs, protocols, today));
  const questions = questionsOf(set, ai, DEFAULTS.candidateMinAssistants);
  const searchConnected = !!s.searchConsole?.property && searchConsoleKeyStatus(ctx.userStateDir).state === 'ok';

  const out = {
    note: 'A preview: nothing was written, drafted or asked. The topics are the skill\'s judgment from what follows; a real weekly run briefs a new page only where its evidence passes the bar, and suggests none in a week where nothing does.',
    settingsFrom: got.state === 'ok' ? 'file' : 'detected',
    setupWouldAsk: detected ? detected.ask : [],
    setupNotes: detected ? detected.notes : [],
    language: s.language ?? null,
    market: s.market ?? null,
    regions: s.regions ?? [],
    siteUrl: s.siteUrl ?? null,
    articlesRoute: s.articlesRoute ?? null,
    product: { name: s.product?.name ?? record.product ?? null, saved: record.facts !== null, path: recordPath, facts: record.facts, buyers: record.buyers },
    questions,
    questionKinds: QUESTION_KINDS,
    questionCount: DEFAULTS.questionCount,
    measuredWeek: ai?.week ?? null,
    searches: searchesOf(search),
    pagesFrom: s.siteUrl ? 'the live site' : siteRoot ? 'the source folder' : 'nowhere: no public address and no site folder',
    pages: pages.map((p) => ({ route: p.route, title: p.title ?? null, h1: p.h1 ?? null, description: p.description ?? null })),
    briefs: briefs.map((b) => ({ slug: b.slug, questionId: b.questionId ?? null, question: b.question ?? null, route: b.route ?? null })),
    research: { kinds: RESEARCH_KINDS, protocols: protocols.map((p) => ({ slug: p.slug, kind: p.kind ?? null, title: p.title ?? null, route: p.route ?? null })), maxResearch: DEFAULTS.maxResearch, maxExplainers: DEFAULTS.maxExplainers },
    competitors: { watched: (s.competitors || []).map((c) => c.name), records: listRecords(ctx.projectRoot).map((r) => r.slug), comparisonKinds: COMPARISON_KINDS, maxComparisons: DEFAULTS.maxComparisons },
    watch: watch ? { confirmed: watch.confirmed ?? null, sources: (watch.sources || []).map((x) => ({ id: x.id, name: x.name, kind: x.kind, region: x.region ?? null })) } : null,
    ceiling: { maxNewPages: DEFAULTS.maxNewPages, weeks: DEFAULTS.newPagesWeeks, since: windowOf(today).from, briefed: writtenInWindow(briefs, today), left },
    bar: { assistantsNotNaming: DEFAULTS.candidateMinAssistants, searchImpressions: DEFAULTS.candidateMinImpressions },
    held,
    waitsOn: waitsOn({ settingsFrom: got.state === 'ok' ? 'file' : 'detected', questionsSaved: !!set, measured: !!ai, searchConnected, held: held.length, left }),
  };
  console.log(flags.json ? JSON.stringify(out, null, 2) : previewText(out));
  return 0;
}

runMain('preview', main);
