#!/usr/bin/env node
/**
 * rescore — scores the stored answers again with the settings as they are now: after
 * the product's aliases or the competitors changed, every week's ai.json says what its
 * answers would have counted. No assistant is asked anything.
 *
 *   discovery-harness rescore [--week <YYYY-Www>] [--json]
 *
 * Every week that has stored answers, or the one named. Each week keeps the question
 * set version it was asked with.
 *
 * Exit 0 done · 2 used wrongly · 3 no settings file.
 *
 * Tested by `rescore.test.mjs`.
 */
import { UsageError } from '../../lib/errors.mjs';
import { listWeeks, readWeek, writeWeek } from '../../lib/history.mjs';
import { config, parseFlags, runMain } from '../../lib/tool.mjs';
import { isWeek } from '../../lib/weeks.mjs';
import { aiRecord, scoringContext } from '../ai-check/aiCheckLib.mjs';
import { readAnswers } from '../ai-check/answers.mjs';

async function main() {
  const { flags, positional } = parseFlags(process.argv.slice(2), { week: 'string', json: 'bool' });
  if (positional.length) throw new UsageError(`unexpected argument "${positional[0]}"`);
  if (flags.week && !isWeek(flags.week)) throw new UsageError(`--week takes an ISO week such as 2026-W51 (got ${flags.week})`);
  const cfg = config();
  const scoring = scoringContext(cfg);
  const done = [];
  for (const week of flags.week ? [flags.week] : listWeeks(cfg.historyDir)) {
    const old = readWeek(cfg.historyDir, week, 'ai');
    if (!old) continue;
    const answers = readAnswers(cfg.historyDir, week).filter((a) => a.questionsVersion === old.questionsVersion && old.assistants.includes(a.assistant));
    const record = aiRecord({ week, takenAt: old.takenAt, set: { version: old.questionsVersion }, answers, skipped: old.skipped, scoring });
    writeWeek(cfg.historyDir, week, 'ai', record);
    done.push({ week, before: old.results.filter((r) => r.mentioned).length, after: record.results.filter((r) => r.mentioned).length });
  }
  if (flags.json) console.log(JSON.stringify(done, null, 2));
  else console.log(done.length ? done.map((d) => `${d.week}: named in ${d.before} → ${d.after} answers`).join('\n') : 'no stored answers to score');
  return 0;
}

runMain('rescore', main);
