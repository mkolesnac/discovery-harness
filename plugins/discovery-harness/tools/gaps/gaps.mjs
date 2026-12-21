#!/usr/bin/env node
/**
 * gaps — the buyer questions the site does not answer yet, with the evidence that they
 * matter, so a run can suggest pages worth adding.
 *
 *   discovery-harness gaps [--json]
 *       what a run judges the candidates from, as JSON, kept as <history>/<week>/gaps.json:
 *       the question set with this week's AI evidence per question (who answered
 *       without naming the product, the competitors named, the sites cited instead, in
 *       how many of the last `gapWindowWeeks` weeks enough assistants answered without
 *       naming it, and the web searches the assistants ran behind it that came back in
 *       `gapWeeks` of those weeks);
 *       the newest search week's searches, each with the page Google showed and whether
 *       it was the homepage; the site's pages (title, main heading, description), read
 *       from the live site or, before launch, from its source folder; the briefs
 *       already written; the ceiling on new pages (`maxNewPages` over `newPagesWeeks`
 *       weeks), how many the window has briefed, and the pages added before that moved
 *       nothing (`held`: while any is, no new page is suggested); the bar a new page's
 *       evidence must pass; and per watched competitor, what a comparison page would
 *       rest on (its record, the questions whose answers name it and not the product,
 *       the searches that hold its name, the comparison briefs about it)
 *   discovery-harness gaps save [--date <YYYY-MM-DD>] < candidates.json
 *       saves the run's candidates for the report: a JSON list, empty where nothing
 *       passed the bar, of {"questionId", "alsoAnswers", "question", "evidence" (one
 *       line), "unique" (what only the product can say, from its facts), and either
 *       "extend" (a page the site has that should hold the answer) or "route" (a new
 *       page, directly in `articlesRoute`) with "searches" (the searches behind it) and,
 *       for a comparison page, "competitor" and "comparison" (vs or alternatives)}, at
 *       most `pageCandidates`, none already briefed; a new page only on strong evidence
 *       (`candidateMinAssistants`, `candidateMinImpressions`) that held in `gapWeeks`
 *       of the last `gapWindowWeeks` weeks, and while no page is held
 *
 * Which question a page already answers, and whether a page the site has could hold
 * it, is the run's judgment, made from this evidence; the tool never guesses it.
 * Writes <history>/<this week>/candidates.json.
 *
 * Exit 0 · 1 the candidates have problems · 2 used wrongly · 3 no settings file.
 *
 * Tested by `gaps.test.mjs`.
 */
import { existsSync, readFileSync } from 'node:fs';

import { resolveSite } from '../../lib/config.mjs';
import { DEFAULTS } from '../../lib/defaults.mjs';
import { HarnessError, UsageError } from '../../lib/errors.mjs';
import { listWeeks, readWeek, writeWeek } from '../../lib/history.mjs';
import { parseQuestions } from '../../lib/questions.mjs';
import { livePages, sourcePages } from '../../lib/sitePages.mjs';
import { config, parseFlags, runMain, todayFrom } from '../../lib/tool.mjs';
import { lastFinalSearchWeek, shiftWeek, weekOf } from '../../lib/weeks.mjs';
import { inArticles } from '../../lib/brief.mjs';
import { heldPages, knownPages, listBriefs, windowOf, writtenInWindow } from '../brief/briefStore.mjs';
import { competitorSlug } from '../../lib/competitor.mjs';
import { COMPARISON_KINDS } from '../../lib/defaults.mjs';
import { recordsBySlug } from '../competitors/competitorsStore.mjs';
import { checkCandidates, competitorEvidence, questionEvidence, searchEvidence } from './gapsLib.mjs';

const readStdin = async () => {
  let s = '';
  for await (const chunk of process.stdin) s += chunk;
  return s;
};

function newest(historyDir, kind, upTo) {
  for (const w of listWeeks(historyDir).reverse()) if (w <= upTo) {
    const v = readWeek(historyDir, w, kind);
    if (v) return v;
  }
  return null;
}

/** The records of `kind` in the `n` ISO weeks up to `upTo`, newest first. */
function windowRecords(historyDir, kind, upTo, n) {
  const from = shiftWeek(upTo, -(n - 1));
  return listWeeks(historyDir).filter((w) => w >= from && w <= upTo).reverse().map((w) => readWeek(historyDir, w, kind)).filter(Boolean);
}

/** The evidence the window gives: the question history, the search weeks, the bar's options. */
function windowEvidence(cfg, week, today) {
  const searchWeek = lastFinalSearchWeek(today, DEFAULTS.searchLagDays);
  return {
    history: windowRecords(cfg.historyDir, 'ai', week, DEFAULTS.gapWindowWeeks),
    searchWeeks: windowRecords(cfg.historyDir, 'search', searchWeek, DEFAULTS.gapWindowWeeks),
    minAssistants: DEFAULTS.candidateMinAssistants,
    minWeeks: DEFAULTS.gapWeeks,
  };
}

async function main() {
  const [sub, ...rest] = process.argv.slice(2);
  const args = sub && !sub.startsWith('--') ? rest : process.argv.slice(2);
  const { flags, positional } = parseFlags(args, { json: 'bool', date: 'string' });
  if (positional.length) throw new UsageError(`unexpected argument "${positional[0]}"`);
  const cfg = config();
  const today = todayFrom();
  const week = weekOf(today);
  if (!existsSync(cfg.questionsPath)) throw new HarnessError('there is no question set yet: the weekly skill drafts it with you first');
  const set = parseQuestions(readFileSync(cfg.questionsPath, 'utf8'));
  const briefs = listBriefs(cfg.projectRoot);

  if (sub === 'save') {
    if (flags.date && !/^\d{4}-\d{2}-\d{2}$/.test(flags.date)) throw new UsageError('--date takes YYYY-MM-DD');
    let list;
    try {
      list = JSON.parse(await readStdin());
    } catch {
      throw new UsageError('gaps save: stdin is not JSON');
    }
    const ai = newest(cfg.historyDir, 'ai', week);
    const search = newest(cfg.historyDir, 'search', lastFinalSearchWeek(today, DEFAULTS.searchLagDays));
    const win = windowEvidence(cfg, week, today);
    const errors = checkCandidates(list, {
      max: DEFAULTS.pageCandidates,
      questionIds: set.questions.map((q) => q.id),
      briefedIds: briefs.flatMap((b) => [b.questionId, ...(b.alsoAnswers || [])]).filter(Boolean),
      competitors: cfg.competitors.map((c) => c.name),
      kinds: COMPARISON_KINDS,
      articlesRoute: cfg.articlesRoute ?? null,
      inArticles,
      sitePages: knownPages(cfg.historyDir, week),
      questions: questionEvidence(set, ai, win),
      search: searchEvidence(search, cfg.siteUrl, Infinity),
      held: heldPages(cfg, briefs, today),
      minAssistants: DEFAULTS.candidateMinAssistants,
      minImpressions: DEFAULTS.candidateMinImpressions,
      minWeeks: DEFAULTS.gapWeeks,
      searchWeeks: win.searchWeeks,
    });
    if (errors.length) throw new HarnessError('the candidates were not saved:', { details: errors });
    writeWeek(cfg.historyDir, week, 'candidates', { week, savedAt: flags.date ?? today, candidates: list });
    console.log(`saved ${list.length} page candidate(s) for ${week}`);
    return 0;
  }
  if (sub && sub !== 'save' && !sub.startsWith('--')) throw new UsageError('gaps takes nothing, or save');

  const site = resolveSite(cfg);
  const ai = newest(cfg.historyDir, 'ai', week);
  const search = newest(cfg.historyDir, 'search', lastFinalSearchWeek(today, DEFAULTS.searchLagDays));
  const pages = cfg.siteUrl ? await livePages(cfg.siteUrl, DEFAULTS.indexMaxPages) : site.root ? sourcePages(site.root, DEFAULTS.indexMaxPages) : [];
  const out = {
    week,
    language: cfg.language,
    pagesFrom: cfg.siteUrl ? 'the live site' : site.root ? 'the source folder' : 'nowhere: no public address and no site folder',
    ceiling: {
      note: 'The most new pages the site takes, never a target: where no candidate passes the bar, suggest none.',
      maxNewPages: DEFAULTS.maxNewPages,
      weeks: DEFAULTS.newPagesWeeks,
      since: windowOf(today).from,
      briefed: writtenInWindow(briefs, today),
      comparisons: { max: DEFAULTS.maxComparisons, briefed: writtenInWindow(briefs, today, (b) => !!b.compare) },
      suggestAtMost: DEFAULTS.pageCandidates,
    },
    bar: { assistantsNotNaming: DEFAULTS.candidateMinAssistants, searchImpressions: DEFAULTS.candidateMinImpressions, weeks: DEFAULTS.gapWeeks, ofWeeks: DEFAULTS.gapWindowWeeks, articlesRoute: cfg.articlesRoute ?? null },
    held: heldPages(cfg, briefs, today),
    questions: questionEvidence(set, ai, windowEvidence(cfg, week, today)),
    searches: searchEvidence(search, cfg.siteUrl),
    competitors: competitorEvidence(cfg.competitors, { ai, search, records: recordsBySlug(cfg.projectRoot), briefs, slugOf: competitorSlug }),
    pages,
    briefs: briefs.map((b) => ({ slug: b.slug, questionId: b.questionId, alsoAnswers: b.alsoAnswers ?? [], question: b.question, route: b.route })),
  };
  writeWeek(cfg.historyDir, week, 'gaps', { week, takenAt: today, pagesFrom: out.pagesFrom, pages: pages.map((p) => ({ route: p.route, title: p.title ?? null, h1: p.h1 ?? null })), held: out.held });
  console.log(JSON.stringify(out, null, 2));
  return 0;
}

runMain('gaps', main);
