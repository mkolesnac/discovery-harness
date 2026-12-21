#!/usr/bin/env node
/**
 * facts — what the AI assistants claim about the product when asked about it by name,
 * held to the product record (the set's `fact` questions, asked by `ai-check` once in
 * `factWeeks` weeks).
 *
 *   discovery-harness facts [--json]
 *       what a run judges the claims from, as JSON: the newest fact week (a week with
 *       fact answers, within the last `factWeeks` weeks), its fact answers (each with
 *       the pages it cited), the product record's text, the verdicts a claim can take,
 *       and whether this fact week was saved already
 *   discovery-harness facts save [--date <YYYY-MM-DD>] < claims.json
 *       saves the run's verdicts: a JSON list of {"questionId", "assistant", "claim"
 *       (word for word from the answer), "verdict" (correct, outdated, wrong, missing,
 *       confused), "record" (the line of the product record it is judged by; needed
 *       for outdated, wrong and missing), "source" (the cited page it rests on, or
 *       null), "confusedWith" (for confused), "raise" (true where it speaks of safety,
 *       legal standing, fraud, a data breach or a named person)}, every fact answer
 *       judged. It reads each cited page a wrong claim rests on, to see whether the page
 *       holds it, and groups the wrong claims into findings with their routes (an update
 *       of a page of the site, a correction draft for another site, the model's memory,
 *       or raised to the owner); a claim repeated by `factRepeat` answers, this fact
 *       week and the ones before, is a finding, a single one is only listed
 *
 * Whether a claim is right is the run's judgment against the record; the tool holds
 * the judgment to the answers' own words and the record's lines, and never guesses.
 * Writes <history>/<fact week>/facts.json. Nothing is sent anywhere.
 *
 * Exit 0 · 1 the claims have problems, or there is no product record · 2 used wrongly ·
 * 3 no settings file.
 *
 * Tested by `facts.test.mjs`.
 */
import { existsSync, readFileSync } from 'node:fs';

import { says } from '../../lib/brief.mjs';
import { resolveSite } from '../../lib/config.mjs';
import { DEFAULTS, FACT_VERDICTS } from '../../lib/defaults.mjs';
import { HarnessError, UsageError } from '../../lib/errors.mjs';
import { listWeeks, readWeek, writeWeek } from '../../lib/history.mjs';
import { request } from '../../lib/net.mjs';
import { textOf } from '../../lib/sitePages.mjs';
import { config, parseFlags, runMain, todayFrom } from '../../lib/tool.mjs';
import { shiftWeek, weekOf } from '../../lib/weeks.mjs';
import { scoringContext } from '../ai-check/aiCheckLib.mjs';
import { readAnswers } from '../ai-check/answers.mjs';
import { checkVerdicts, factAnswers, findings } from './factsLib.mjs';

const readStdin = async () => {
  let s = '';
  for await (const chunk of process.stdin) s += chunk;
  return s;
};

/** The newest week up to `week`, within `factWeeks` weeks, that holds fact answers; null where none does. */
function factWeek(h, week) {
  const from = shiftWeek(week, -(DEFAULTS.factWeeks - 1));
  return listWeeks(h).filter((w) => w >= from && w <= week).reverse().find((w) => factAnswers(readAnswers(h, w)).length) ?? null;
}

/** Whether a cited page holds a claim: true, false, or null where it could not be read. */
async function pageHolds(url, claim) {
  try {
    const res = await request({ url });
    return res.status === 200 ? says(textOf(res.text), claim) : null;
  } catch (err) {
    if (err instanceof HarnessError) return null;
    throw err;
  }
}

async function main() {
  const [sub, ...rest] = process.argv.slice(2);
  const args = sub && !sub.startsWith('--') ? rest : process.argv.slice(2);
  const { flags, positional } = parseFlags(args, { json: 'bool', date: 'string' });
  if (positional.length) throw new UsageError(`unexpected argument "${positional[0]}"`);
  if (sub && sub !== 'save' && !sub.startsWith('--')) throw new UsageError('facts takes nothing, or save');
  const cfg = config();
  const today = todayFrom();
  const h = cfg.historyDir;
  const recordPath = resolveSite(cfg).facts;
  if (!existsSync(recordPath)) throw new HarnessError('there is no product record to hold the claims to: the weekly run drafts it with you first');
  const recordText = readFileSync(recordPath, 'utf8');
  const week = factWeek(h, weekOf(today));
  const answers = week ? factAnswers(readAnswers(h, week)) : [];

  if (sub === 'save') {
    if (flags.date && !/^\d{4}-\d{2}-\d{2}$/.test(flags.date)) throw new UsageError('--date takes YYYY-MM-DD');
    if (!week) throw new HarnessError(`no fact answers in the last ${DEFAULTS.factWeeks} weeks: ai-check asks the fact questions first`);
    let list;
    try {
      list = JSON.parse(await readStdin());
    } catch {
      throw new UsageError('facts save: stdin is not JSON');
    }
    const errors = checkVerdicts(list, { answers, recordText });
    if (errors.length) throw new HarnessError('the claims were not saved:', { details: errors });
    const claims = [];
    for (const c of list) {
      const holds = c.verdict !== 'correct' && c.source ? await pageHolds(c.source, c.claim) : null;
      claims.push({ questionId: c.questionId, assistant: c.assistant, claim: c.claim, verdict: c.verdict, record: c.record ?? null, source: c.source ?? null, ...(c.source && c.verdict !== 'correct' ? { holds } : {}), confusedWith: c.confusedWith ?? null, raise: c.raise === true });
    }
    const earlier = listWeeks(h)
      .filter((w) => w < week)
      .slice(-DEFAULTS.factWeeks * 3)
      .flatMap((w) => (readWeek(h, w, 'facts')?.claims || []).map((c) => ({ ...c, week: w })));
    const found = findings(claims, { domains: scoringContext(cfg).domains, earlier, repeat: DEFAULTS.factRepeat });
    writeWeek(h, week, 'facts', { week, savedAt: flags.date ?? today, answers: answers.length, claims, findings: found });
    const n = found.filter((f) => f.finding).length;
    console.log(`saved ${claims.length} claim(s) from ${answers.length} fact answer(s) of ${week}: ${n ? `${n} finding(s)` : 'nothing wrong repeated'}${found.some((f) => f.raised) ? ', and something for you to decide' : ''}`);
    return 0;
  }

  console.log(
    JSON.stringify(
      {
        week,
        saved: week ? !!readWeek(h, week, 'facts') : false,
        note: week ? 'Split each answer into its claims, judge each against the record, and save them all with `facts save`.' : `No fact answers in the last ${DEFAULTS.factWeeks} weeks: ai-check asks the fact questions once in ${DEFAULTS.factWeeks} weeks.`,
        verdicts: FACT_VERDICTS,
        repeat: DEFAULTS.factRepeat,
        record: recordText,
        answers,
      },
      null,
      2,
    ),
  );
  return 0;
}

runMain('facts', main);
