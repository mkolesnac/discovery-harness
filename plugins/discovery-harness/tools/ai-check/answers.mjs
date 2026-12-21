/**
 * The raw answers of a week, one file each under
 * <history>/<week>/answers/<assistant>/<question id>.json:
 *
 *   { questionId, kind, question, assistant, model, askedAt, text, citations, searches } or, where
 *   the call failed, { …, error } in place of text and citations.
 *
 * Shared by `ai-check`, which writes them, and `rescore`, which reads them again.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { writeJson } from '../../lib/history.mjs';

export function answersDir(historyDir, week) {
  return join(historyDir, week, 'answers');
}

export function answerPath(historyDir, week, assistant, questionId) {
  return join(answersDir(historyDir, week), assistant, `${questionId}.json`);
}

export function writeAnswer(historyDir, week, answer) {
  return writeJson(answerPath(historyDir, week, answer.assistant, answer.questionId), answer);
}

/** Every stored answer of a week. */
export function readAnswers(historyDir, week) {
  const dir = answersDir(historyDir, week);
  if (!existsSync(dir)) return [];
  const out = [];
  for (const a of readdirSync(dir).sort()) {
    for (const f of readdirSync(join(dir, a)).filter((n) => n.endsWith('.json')).sort()) out.push(JSON.parse(readFileSync(join(dir, a, f), 'utf8')));
  }
  return out;
}
