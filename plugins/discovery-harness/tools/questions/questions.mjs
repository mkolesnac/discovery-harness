#!/usr/bin/env node
/**
 * questions — the question set the weekly AI check asks (lib/questions.mjs says its
 * file's form).
 *
 *   discovery-harness questions sources
 *       what a draft is made from: the product's name, the language and country the
 *       buyers ask in, every section of the product record and its buyers, the searches the site showed for most in the last four
 *       search weeks (none before the site is live), the kinds a question can be, and
 *       the set as it stands
 *   discovery-harness questions check [--json]
 *       the set's problems, one per line; exit 1 when it has any
 *   discovery-harness questions write [--date <YYYY-MM-DD>] < questions.json
 *       writes the set from a JSON list of {"kind", "text"} on stdin: a question already
 *       in the set keeps its id, a new one takes a new id, an id is never reused, and
 *       the version moves when anything changed; refuses a set the check would fail
 *
 * Exit 0 done · 1 the set has problems, or there is no product record · 2 used
 * wrongly · 3 no settings file.
 *
 * Tested by `questions.test.mjs`.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, relative } from 'node:path';

import { resolveSite } from '../../lib/config.mjs';
import { DEFAULTS, QUESTION_KINDS } from '../../lib/defaults.mjs';
import { readRecord } from '../../lib/records.mjs';
import { HarnessError, UsageError } from '../../lib/errors.mjs';
import { listWeeks, readWeek } from '../../lib/history.mjs';
import { checkQuestions, formatQuestions, nextSet, parseQuestions } from '../../lib/questions.mjs';
import { config, parseFlags, runMain, todayFrom } from '../../lib/tool.mjs';
import { inflects, parseWanted, productNames, topSearches } from './questionsLib.mjs';

const readStdin = async () => {
  let s = '';
  for await (const chunk of process.stdin) s += chunk;
  return s;
};

function currentSet(cfg) {
  return existsSync(cfg.questionsPath) ? parseQuestions(readFileSync(cfg.questionsPath, 'utf8')) : null;
}

async function main() {
  const [sub, ...rest] = process.argv.slice(2);
  const { flags, positional } = parseFlags(rest, { json: 'bool', date: 'string' });
  if (positional.length) throw new UsageError(`unexpected argument "${positional[0]}"`);
  const cfg = config();
  const limits = { names: productNames(cfg), inflect: inflects(cfg.language), ...DEFAULTS.questionCount };

  if (sub === 'sources') {
    const records = readRecord(resolveSite(cfg).facts);
    const searchWeeks = listWeeks(cfg.historyDir).map((w) => readWeek(cfg.historyDir, w, 'search')).filter(Boolean);
    const out = {
      product: cfg.product.name,
      language: cfg.language,
      market: cfg.market,
      brandNames: limits.names,
      kinds: QUESTION_KINDS,
      count: { min: limits.min, max: limits.max },
      facts: records.facts,
      buyers: records.buyers,
      searches: topSearches(searchWeeks),
      current: currentSet(cfg),
    };
    console.log(JSON.stringify(out, null, 2));
    return 0;
  }

  if (sub === 'check') {
    const set = currentSet(cfg);
    if (!set) throw new HarnessError(`there is no question set yet (${relative(cfg.projectRoot, cfg.questionsPath)})`);
    const errors = checkQuestions(set, limits);
    if (flags.json) console.log(JSON.stringify({ version: set.version, questions: set.questions.length, errors }, null, 2));
    else console.log(errors.length ? errors.join('\n') : `question set version ${set.version}: ${set.questions.length} questions, ok`);
    return errors.length ? 1 : 0;
  }

  if (sub === 'write') {
    if (flags.date && !/^\d{4}-\d{2}-\d{2}$/.test(flags.date)) throw new UsageError('--date takes YYYY-MM-DD');
    let wanted;
    try {
      wanted = parseWanted(await readStdin());
    } catch (err) {
      throw new UsageError(`questions write: ${err.message}`);
    }
    const current = currentSet(cfg);
    const next = nextSet(current, wanted);
    const confirmed = next.changed ? (flags.date ?? todayFrom()) : current.confirmed;
    const errors = checkQuestions({ version: next.version, questions: next.questions }, limits);
    if (errors.length) throw new HarnessError('the set was not written:', { details: errors });
    if (!next.changed) {
      console.log(`question set unchanged (version ${next.version})`);
      return 0;
    }
    mkdirSync(dirname(cfg.questionsPath), { recursive: true });
    writeFileSync(cfg.questionsPath, formatQuestions({ product: cfg.product.name, version: next.version, confirmed, questions: next.questions, retired: next.retired }));
    console.log(`wrote question set version ${next.version}: ${next.questions.length} questions (${relative(cfg.projectRoot, cfg.questionsPath)})`);
    return 0;
  }

  throw new UsageError('questions takes sources, check or write');
}

runMain('questions', main);
