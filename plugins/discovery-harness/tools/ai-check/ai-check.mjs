#!/usr/bin/env node
/**
 * ai-check — asks the AI assistants the question set, as a buyer would, and records
 * whether they name the product, cite its site, which competitors they name and which
 * sites they cite.
 *
 *   discovery-harness ai-check [--force] [--json]
 *
 * Asks in the settings' `language` (the questions are written in it) and tells each
 * assistant's web search the buyers' country (`market`) where its API takes one.
 *
 * Asks every question of the set (`questions` in the settings) to every assistant in
 * the settings that has a key, once this ISO week (a `fact` question once in
 * `factWeeks` weeks, its answers kept for `facts` and left out of ai.json): an answer already stored this week
 * is not asked again, so a run broken off goes on where it stopped; --force asks every
 * one again. Refuses a week that would ask more than `maxAnswersPerWeek` answers.
 * Writes each raw answer under <history>/<week>/answers/ and the week's scores to
 * <history>/<week>/ai.json. A failed call is recorded as that answer's error and the
 * rest go on.
 *
 * Exit 0 done · 1 no question set, a set with problems, or every call failed ·
 * 2 used wrongly · 3 no settings file.
 *
 * Tested by `ai-check.test.mjs`.
 */
import { existsSync, readFileSync } from 'node:fs';

import { ask } from '../../lib/apis/assistants.mjs';
import { ASSISTANTS, DEFAULTS, modelOf } from '../../lib/defaults.mjs';
import { HarnessError, UsageError } from '../../lib/errors.mjs';
import { listWeeks, writeWeek } from '../../lib/history.mjs';
import { checkQuestions, parseQuestions } from '../../lib/questions.mjs';
import { config, parseFlags, runMain, todayFrom } from '../../lib/tool.mjs';
import { shiftWeek, weekOf } from '../../lib/weeks.mjs';
import { inflects, productNames } from '../questions/questionsLib.mjs';
import { aiRecord, factsDue, plan, scoringContext } from './aiCheckLib.mjs';
import { readAnswers, writeAnswer } from './answers.mjs';

async function main() {
  const { flags, positional } = parseFlags(process.argv.slice(2), { force: 'bool', json: 'bool' });
  if (positional.length) throw new UsageError(`unexpected argument "${positional[0]}"`);
  const cfg = config();
  if (!existsSync(cfg.questionsPath)) throw new HarnessError('there is no question set yet: the weekly skill drafts it with you first');
  const set = parseQuestions(readFileSync(cfg.questionsPath, 'utf8'));
  const problems = checkQuestions(set, { names: productNames(cfg), inflect: inflects(cfg.language), ...DEFAULTS.questionCount });
  if (problems.length) throw new HarnessError('the question set has problems:', { details: problems });

  const today = todayFrom();
  const week = weekOf(today);
  const assistants = cfg.assistants.filter((a) => cfg.keysSet[a]);
  const skipped = cfg.assistants.filter((a) => !cfg.keysSet[a]).map((a) => ({ assistant: a, why: `no ${ASSISTANTS[a].key}` }));
  if (!assistants.length) throw new HarnessError('no assistant in the settings has a key: discovery-harness doctor says where the keys go');

  const stored = readAnswers(cfg.historyDir, week).filter((a) => !a.error && a.questionsVersion === set.version);
  const answered = new Set(stored.map((a) => `${a.assistant}/${a.questionId}`));
  // The fact questions are asked once in `factWeeks` weeks; a week that began them finishes them.
  const factWeeksBefore = listWeeks(cfg.historyDir).filter((w) => w < week && readAnswers(cfg.historyDir, w).some((a) => a.kind === 'fact' && !a.error));
  const askFacts = readAnswers(cfg.historyDir, week).some((a) => a.kind === 'fact') || factsDue(week, factWeeksBefore, { factWeeks: DEFAULTS.factWeeks, shift: shiftWeek });
  const questions = set.questions.filter((q) => q.kind !== 'fact' || askFacts);
  const todo = plan({ questions, assistants, answered, force: flags.force });
  const total = questions.length * assistants.length;
  if (total > DEFAULTS.maxAnswersPerWeek) throw new HarnessError(`${total} answers a week is over the cap of ${DEFAULTS.maxAnswersPerWeek}: ask fewer questions or fewer assistants`);

  let failed = 0;
  for (const { question, assistant } of todo) {
    const base = { questionId: question.id, kind: question.kind, question: question.text, questionsVersion: set.version, assistant, askedAt: today };
    const model = modelOf(assistant);
    try {
      const got = await ask(assistant, question.text, { model, key: process.env[ASSISTANTS[assistant].key], country: cfg.market });
      writeAnswer(cfg.historyDir, week, { ...base, model: got.model, text: got.text, citations: got.citations, searches: got.searches ?? [] });
    } catch (err) {
      if (!(err instanceof HarnessError)) throw err;
      failed += 1;
      writeAnswer(cfg.historyDir, week, { ...base, model, error: err.message });
    }
  }

  const answers = readAnswers(cfg.historyDir, week).filter((a) => a.questionsVersion === set.version && assistants.includes(a.assistant));
  const record = aiRecord({ week, takenAt: today, set, answers, skipped, scoring: scoringContext(cfg) });
  writeWeek(cfg.historyDir, week, 'ai', record);
  const ok = record.results.filter((r) => !r.error);
  const mentioned = ok.filter((r) => r.mentioned).length;
  const factAnswers = answers.filter((a) => a.kind === 'fact' && !a.error).length;
  if (flags.json) console.log(JSON.stringify({ week, asked: todo.length, failed, answers: ok.length, mentioned, factAnswers }, null, 2));
  else console.log(`AI check ${week}: named in ${mentioned} of ${ok.length} answers (${todo.length} asked now${failed ? `, ${failed} failed` : ''})${factAnswers ? `; ${factAnswers} fact answer(s) for the fact check` : ''}`);
  return todo.length && failed === todo.length ? 1 : 0;
}

runMain('ai-check', main);
