#!/usr/bin/env node
/**
 * gaps — the buyer questions the site does not answer yet, with the evidence that they
 * matter, so a run can suggest pages worth adding.
 *
 *   discovery-harness gaps [--json]
 *       what a run judges the candidates from, as JSON: the question set with this
 *       week's AI evidence per question (who answered without naming the product, the
 *       competitors named, the sites cited instead); the newest search week's searches,
 *       each with the page Google showed and whether it was the homepage; the site's
 *       pages (title, main heading, description), read from the live site or, before
 *       launch, from its source folder; the briefs already written; how many briefs
 *       this week still takes; and per watched competitor, what a comparison page would
 *       rest on (its record, the questions whose answers name it and not the product,
 *       the searches that hold its name, the comparison briefs about it)
 *   discovery-harness gaps save [--date <YYYY-MM-DD>] < candidates.json
 *       saves the run's candidates for the report: a JSON list of {"questionId",
 *       "question", "route", "evidence" (one line), "unique" (what only the product can
 *       say, from its facts), and for a comparison page "competitor" and "comparison"
 *       (vs or alternatives)}, at most `pageCandidates`, none already briefed
 *
 * Which question a page already answers is the run's judgment, made from this
 * evidence; the tool never guesses it. Writes <history>/<this week>/candidates.json.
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
import { lastFinalSearchWeek, weekOf } from '../../lib/weeks.mjs';
import { listBriefs, writtenIn } from '../brief/briefStore.mjs';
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
    const errors = checkCandidates(list, { max: DEFAULTS.pageCandidates, questionIds: set.questions.map((q) => q.id), briefedIds: briefs.map((b) => b.questionId).filter(Boolean), competitors: cfg.competitors.map((c) => c.name), kinds: COMPARISON_KINDS });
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
    cap: {
      max: DEFAULTS.maxPagesPerWeek,
      writtenThisWeek: writtenIn(briefs, week),
      suggest: DEFAULTS.pageCandidates,
      comparisons: { max: DEFAULTS.maxComparisonsPerWeek, writtenThisWeek: briefs.filter((b) => b.compare && weekOf(b.written) === week).length },
    },
    questions: questionEvidence(set, ai),
    searches: searchEvidence(search, cfg.siteUrl),
    competitors: competitorEvidence(cfg.competitors, { ai, search, records: recordsBySlug(cfg.projectRoot), briefs, slugOf: competitorSlug }),
    pages,
    briefs: briefs.map((b) => ({ slug: b.slug, questionId: b.questionId, question: b.question, route: b.route })),
  };
  console.log(JSON.stringify(out, null, 2));
  return 0;
}

runMain('gaps', main);
