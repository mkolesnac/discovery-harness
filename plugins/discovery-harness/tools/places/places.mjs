#!/usr/bin/env node
/**
 * places — the pages on other sites where a mention of the product would count most
 * (part 3): those the AI assistants cite when they answer a buyer question without
 * naming the product, over the last `placesWeeks` weeks with an AI check.
 *
 *   discovery-harness places [--json]
 *       the places, most cited first, as JSON: each one's address (or its site alone,
 *       where the assistant cited through a redirect), its kind from the table of
 *       well-known platforms (thread, listing, or unknown until the run reads it), the
 *       assistants, answers and questions that cite it, the drafts it has, and when its
 *       site takes another draft; with the week's cap and the drafts still waiting for
 *       the owner. The product's own domains, competitors' domains, platforms of kind
 *       `never` and places set aside are left out.
 *   discovery-harness places save [--date <YYYY-MM-DD>] < picks.json
 *       saves the week's picks for the report: a JSON list of {"url", "kind" (listing,
 *       reply, pitch, review-request), "evidence" (one line)}, at most
 *       `maxMentionsPerWeek`, each among the places listed
 *   discovery-harness places skip <address> --why <text>
 *       sets a place aside for good: its rules forbid a maker's post, or it is off topic
 *
 * Which places to pick, and what kind each really is, is the run's judgment, made from
 * this evidence and from reading the page; the tool never guesses it. Writes
 * <history>/<this week>/places.json, and <state>/mentions/skipped.json.
 *
 * Exit 0 · 1 the picks have problems · 2 used wrongly · 3 no settings file.
 *
 * Tested by `places.test.mjs`.
 */
import { existsSync, readFileSync } from 'node:fs';

import { DEFAULTS } from '../../lib/defaults.mjs';
import { HarnessError, UsageError } from '../../lib/errors.mjs';
import { listWeeks, readWeek, writeWeek } from '../../lib/history.mjs';
import { placeKey } from '../../lib/mention.mjs';
import { parseQuestions } from '../../lib/questions.mjs';
import { config, parseFlags, runMain, todayFrom } from '../../lib/tool.mjs';
import { weekOf } from '../../lib/weeks.mjs';
import { readAnswers } from '../ai-check/answers.mjs';
import { listMentions, readSkipped, writeSkipped } from '../mention/mentionStore.mjs';
import { checkPicks, rankPlaces } from './placesLib.mjs';

const readStdin = async () => {
  let s = '';
  for await (const chunk of process.stdin) s += chunk;
  return s;
};

/** The places of the project as it stands. */
function placesOf(cfg, today) {
  const week = weekOf(today);
  const h = cfg.historyDir;
  const weeks = listWeeks(h)
    .filter((w) => w <= week && readWeek(h, w, 'ai'))
    .slice(-DEFAULTS.placesWeeks)
    .map((w) => ({ week: w, ai: readWeek(h, w, 'ai'), answers: readAnswers(h, w) }));
  const questions = existsSync(cfg.questionsPath) ? parseQuestions(readFileSync(cfg.questionsPath, 'utf8')).questions : [];
  const mentions = listMentions(cfg.stateDir);
  return {
    weeks: weeks.map((w) => w.week),
    mentions,
    places: rankPlaces({
      weeks,
      questions,
      ownDomains: cfg.product.domains || [],
      competitorDomains: (cfg.competitors || []).map((c) => c.domain).filter(Boolean),
      skipped: readSkipped(cfg.stateDir).map((s) => s.key),
      mentions,
      today,
      siteDays: DEFAULTS.mentionSiteDays,
    }),
  };
}

async function main() {
  const [sub, ...rest] = process.argv.slice(2);
  const args = sub && !sub.startsWith('--') ? rest : process.argv.slice(2);
  const { flags, positional } = parseFlags(args, { json: 'bool', date: 'string', why: 'string' });
  const cfg = config();
  const today = flags.date ?? todayFrom();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) throw new UsageError('--date takes YYYY-MM-DD');
  const week = weekOf(today);

  if (sub === 'skip') {
    const [url] = positional;
    if (!url || positional.length > 1 || !placeKey(url)) throw new UsageError('usage: discovery-harness places skip <address> --why <text>');
    if (!flags.why?.trim()) throw new UsageError('places skip needs --why <text>');
    const list = readSkipped(cfg.stateDir).filter((s) => s.key !== placeKey(url));
    writeSkipped(cfg.stateDir, [...list, { key: placeKey(url), url, why: flags.why.trim(), on: today }]);
    console.log(`set aside ${placeKey(url)}`);
    return 0;
  }
  if (positional.length) throw new UsageError(`unexpected argument "${positional[0]}"`);
  const { weeks, mentions, places } = placesOf(cfg, today);

  if (sub === 'save') {
    let list;
    try {
      list = JSON.parse(await readStdin());
    } catch {
      throw new UsageError('places save: stdin is not JSON');
    }
    const errors = checkPicks(list, { max: DEFAULTS.maxMentionsPerWeek, places });
    if (errors.length) throw new HarnessError('the picks were not saved:', { details: errors });
    writeWeek(cfg.historyDir, week, 'places', { week, savedAt: today, places: list.map((p) => ({ ...p, key: placeKey(p.url) })) });
    console.log(`saved ${list.length} place(s) worth a mention for ${week}`);
    return 0;
  }
  if (sub && !sub.startsWith('--')) throw new UsageError('places takes nothing, save or skip');

  const out = {
    week,
    language: cfg.language,
    fromWeeks: weeks,
    cap: { max: DEFAULTS.maxMentionsPerWeek, writtenThisWeek: mentions.filter((m) => weekOf(m.written) === week).length, siteDays: DEFAULTS.mentionSiteDays },
    waiting: mentions.filter((m) => m.status === 'drafted').map((m) => ({ slug: m.slug, kind: m.kind, place: m.place.url, written: m.written })),
    places: places.slice(0, DEFAULTS.placesListed),
  };
  console.log(JSON.stringify(out, null, 2));
  return 0;
}

runMain('places', main);
