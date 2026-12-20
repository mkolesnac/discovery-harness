#!/usr/bin/env node
/**
 * research — original research (part 7): a tutorial whose every step was run, a case
 * study of the product on one sample before and after, or a study that answers a
 * question near the product's subject by an experiment. Each piece begins as a
 * protocol the owner approves before anything runs. Rare: at most `maxResearch` over
 * `newPagesWeeks` weeks, within `maxNewPages`; a ceiling, never a target.
 *
 *   discovery-harness research
 *       what a run judges a topic from, as JSON: the question set with this week's AI
 *       evidence, the bar a new page's evidence must pass, the ceiling and how much of
 *       it is left, the pages added before that moved nothing (`held`), the sample
 *       commands the settings name, the limits a protocol may set, and every protocol
 *       with whether it stands approved
 *   discovery-harness research protocol [--date <YYYY-MM-DD>] < protocol.json
 *       writes discovery/research/<slug>.md from {"kind", "title", "questionId",
 *       "route", "evidence", "ranksNow": [{"url", "read", "lacks"}], "firstHand",
 *       "method", "sample": {"kind", "what", "permission"}, "variants": [{"id",
 *       "label"}], "steps": [{"id", "does", "variant", and one of "command",
 *       "sample" with "input", "ask" with "prompt" and "save", "read": {"url",
 *       "find", "record"}, "shoot": {"name", and
 *       one of "step" with "file", "path", "url"; "steps"}}], "measures",
 *       "dependsOn", an analysis's "subjects": [{"name", "step"}] and "people", "limits": {"steps", "minutes", "usd", "estimate"}}; refuses one
 *       that breaks a rule, naming each (lib/research.mjs). Written again, it is no
 *       longer approved
 *   discovery-harness research approve <slug> [--date <YYYY-MM-DD>]
 *       records the owner's yes to the protocol as it stands, with its fingerprint; the
 *       skill runs it only after the owner said yes. A change to the protocol after it
 *       voids the approval
 *   discovery-harness research show <slug>
 *       the protocol as JSON, with whether it stands approved, and its attempts
 *   discovery-harness research run <slug> [--again]
 *       runs every step of an approved protocol, in order, as a new attempt under
 *       <state>/research/<slug>/ (outside git): command steps in the attempt's own work
 *       folder, sample steps from the project root with {input} and {out} filled in,
 *       model calls by the plugin with their cost counted against the protocol's limit,
 *       public pages read and kept as they were that day, with the words looked for
 *       found or not,
 *       screenshots in an empty browser profile with the page's basic checks measured.
 *       The assistants' keys are kept from the commands it runs. A failed step is
 *       recorded, and the steps resting on it are not run; nothing is retried quietly.
 *       A protocol that ran already runs again only with --again, and every attempt is
 *       kept and counted
 *
 * Exit 0 done · 1 a rule broken, a step failed, or no such protocol · 2 used wrongly · 3 no settings file.
 *
 * Tested by `research.test.mjs`.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { relative } from 'node:path';

import { slugOf } from '../../lib/brief.mjs';
import { resolveApp } from '../../lib/config.mjs';
import { DEFAULTS } from '../../lib/defaults.mjs';
import { HarnessError, UsageError } from '../../lib/errors.mjs';
import { listWeeks, readWeek } from '../../lib/history.mjs';
import { parseQuestions } from '../../lib/questions.mjs';
import { approveText, checkProtocol, fingerprint, formatProtocol, isApproved, limitsOf, parseProtocol } from '../../lib/research.mjs';
import { config, parseFlags, runMain, todayFrom } from '../../lib/tool.mjs';
import { weekOf } from '../../lib/weeks.mjs';
import { heldPages, knownPages, listBriefs, writtenInWindow } from '../brief/briefStore.mjs';
import { questionEvidence } from '../gaps/gapsLib.mjs';
import { listProtocols, protocolPath, protocolsInWindow, researchDir } from './researchStore.mjs';
import { listAttempts, runAttempt } from './researchRun.mjs';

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

/** The files of the app's source, as git tracks them, relative to its folder; null where there is no app. */
function appFiles(cfg) {
  const dir = resolveApp(cfg);
  if (!dir || !existsSync(dir)) return null;
  try {
    return execFileSync('git', ['ls-files'], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).split('\n').filter(Boolean);
  } catch {
    return null;
  }
}

/** The new pages the window has taken: briefs written in it, and protocols begun in it whose page has no brief yet. */
function pagesTaken(briefs, protocols, today, except = null) {
  const routes = new Set(briefs.map((b) => b.route));
  return writtenInWindow(briefs, today) + protocolsInWindow(protocols, today).filter((p) => p.slug !== except && !routes.has(p.route)).length;
}

/** How many research pieces the window still takes. */
function researchLeft(briefs, protocols, today, except = null) {
  const begun = protocolsInWindow(protocols, today).filter((p) => p.slug !== except).length;
  return Math.max(0, Math.min(DEFAULTS.maxResearch - begun, DEFAULTS.maxNewPages - pagesTaken(briefs, protocols, today, except)));
}

const summary = (p) => ({ slug: p.slug, kind: p.kind ?? null, title: p.title ?? null, questionId: p.questionId ?? null, route: p.route ?? null, written: p.written, approved: isApproved(p), approvedOn: p.approved?.date ?? null, changedSinceApproved: !!p.approved && !isApproved(p) });

async function main() {
  const [sub, ...rest] = process.argv.slice(2);
  const { flags, positional } = parseFlags(sub && !sub.startsWith('--') ? rest : process.argv.slice(2), { date: 'string', json: 'bool', again: 'bool' });
  if (flags.date && !/^\d{4}-\d{2}-\d{2}$/.test(flags.date)) throw new UsageError('--date takes YYYY-MM-DD');
  const cfg = config();
  const today = flags.date ?? todayFrom();
  const week = weekOf(today);
  const protocols = listProtocols(cfg.projectRoot);
  const briefs = listBriefs(cfg.projectRoot);

  if (!sub || sub.startsWith('--')) {
    if (positional.length) throw new UsageError(`unexpected argument "${positional[0]}"`);
    const set = existsSync(cfg.questionsPath) ? parseQuestions(readFileSync(cfg.questionsPath, 'utf8')) : { questions: [] };
    const out = {
      week,
      ceiling: {
        note: 'The most research the site takes, never a target: most months no topic passes, and that is a good month.',
        maxResearch: DEFAULTS.maxResearch,
        maxNewPages: DEFAULTS.maxNewPages,
        weeks: DEFAULTS.newPagesWeeks,
        begun: protocolsInWindow(protocols, today).length,
        left: researchLeft(briefs, protocols, today),
      },
      bar: { assistantsNotNaming: DEFAULTS.candidateMinAssistants, searchImpressions: DEFAULTS.candidateMinImpressions, articlesRoute: cfg.articlesRoute ?? null },
      held: heldPages(cfg, briefs, today),
      questions: questionEvidence(set, newest(cfg.historyDir, 'ai', week)),
      samples: (cfg.samples || []).map((s) => s.name),
      limits: { most: DEFAULTS.researchLimits, maxSteps: DEFAULTS.researchMaxSteps, maxReads: DEFAULTS.researchMaxReads },
      protocols: protocols.map(summary),
    };
    console.log(JSON.stringify(out, null, 2));
    return 0;
  }

  if (sub === 'protocol') {
    if (positional.length) throw new UsageError(`unexpected argument "${positional[0]}"`);
    let p;
    try {
      p = JSON.parse(await readStdin());
    } catch {
      throw new UsageError('research protocol: stdin is not JSON');
    }
    const slug = slugOf(p.route, p.title);
    const before = protocols.find((x) => x.slug === slug) ?? null;
    const set = existsSync(cfg.questionsPath) ? parseQuestions(readFileSync(cfg.questionsPath, 'utf8')) : { questions: [] };
    const files = appFiles(cfg);
    const errors = checkProtocol({ ...p, slug }, {
      questionIds: set.questions.map((q) => q.id),
      articlesRoute: cfg.articlesRoute ?? null,
      sitePages: knownPages(cfg.historyDir, week),
      samples: cfg.samples || [],
      maxLimits: DEFAULTS.researchLimits,
      maxSteps: DEFAULTS.researchMaxSteps,
      maxReads: DEFAULTS.researchMaxReads,
      appFiles: files,
      researchInWindow: before ? 0 : protocolsInWindow(protocols, today).length,
      maxResearch: DEFAULTS.maxResearch,
      pagesInWindow: before ? 0 : pagesTaken(briefs, protocols, today),
      maxNewPages: DEFAULTS.maxNewPages,
      windowWeeks: DEFAULTS.newPagesWeeks,
      held: before ? [] : heldPages(cfg, briefs, today),
      others: protocols,
    });
    if (p.dependsOn?.length && !files) errors.push('dependsOn names files of the app, and the settings name no app source (appRoot)');
    if (errors.length) throw new HarnessError('the protocol was not written:', { details: errors });
    const { approved, written, ...fields } = p;
    const full = { ...fields, language: cfg.language, limits: { ...limitsOf(p, DEFAULTS.researchLimits), ...(p.limits?.estimate ? { estimate: p.limits.estimate } : {}) }, written: before?.written ?? today };
    mkdirSync(researchDir(cfg.projectRoot), { recursive: true });
    const path = protocolPath(cfg.projectRoot, slug);
    writeFileSync(path, formatProtocol(full, { product: cfg.product.name }));
    console.log(`wrote the protocol ${slug} (${relative(cfg.projectRoot, path)}); ${before ? 'written again, it waits for the owner\'s yes again' : 'it waits for the owner\'s yes'} (fingerprint ${fingerprint(full)})`);
    return 0;
  }

  if (sub === 'run') {
    const [slug] = positional;
    if (!slug) throw new UsageError('usage: discovery-harness research run <slug> [--again]');
    const p = protocols.find((x) => x.slug === slug);
    if (!p) throw new HarnessError(`there is no protocol ${slug}`);
    if (!isApproved(p)) throw new HarnessError(p.approved ? `the protocol ${slug} changed after the owner approved it on ${p.approved.date}: it runs once the owner says yes to it as it stands` : `the protocol ${slug} is not approved: nothing runs before the owner says yes to it`);
    const attempts = listAttempts(cfg.stateDir, slug);
    const same = attempts.filter((a) => a.fingerprint === fingerprint(p));
    if (same.length && !flags.again) throw new HarnessError(`the protocol ${slug} ran already on ${same.at(-1).ranOn} (attempt ${same.at(-1).attempt}): --again runs it once more, and every attempt is kept and counted`);
    const { text, path, ...fields } = p;
    const n = (attempts.at(-1)?.attempt ?? 0) + 1;
    const r = await runAttempt(cfg, fields, { slug, n, today });
    console.log(
      JSON.stringify(
        {
          slug,
          attempt: n,
          attemptsOfThisProtocol: same.length + 1,
          ok: r.ok,
          spentUsd: r.spentUsd,
          limits: r.limits,
          folder: relative(cfg.projectRoot, r.dir),
          steps: r.steps.map(({ stdout, stderr, ...x }) => ({ ...x, stdoutEnd: stdout ? stdout.slice(-300) : undefined, stderrEnd: stderr ? stderr.slice(-300) : undefined })),
        },
        null,
        2,
      ),
    );
    return r.ok ? 0 : 1;
  }

  if (sub === 'approve' || sub === 'show') {
    const [slug] = positional;
    if (!slug) throw new UsageError(`usage: discovery-harness research ${sub} <slug>`);
    const p = protocols.find((x) => x.slug === slug);
    if (!p) throw new HarnessError(`there is no protocol ${slug}`);
    if (sub === 'show') {
      const { text, path, ...fields } = p;
      const attempts = listAttempts(cfg.stateDir, slug).map((a) => ({ attempt: a.attempt, ranOn: a.ranOn, ok: a.ok, ofThisProtocol: a.fingerprint === fingerprint(parseProtocol(text)), failed: a.failed, notRun: a.notRun, spentUsd: a.spentUsd }));
      console.log(JSON.stringify({ ...fields, ...summary(p), fingerprint: fingerprint(parseProtocol(text)), attempts }, null, 2));
      return 0;
    }
    if (isApproved(p)) {
      console.log(`the protocol ${slug} stands approved since ${p.approved.date}`);
      return 0;
    }
    writeFileSync(p.path, approveText(p.text, today));
    console.log(`recorded the owner's yes to the protocol ${slug} on ${today} (fingerprint ${fingerprint(parseProtocol(p.text))})`);
    return 0;
  }

  throw new UsageError('research takes nothing (the evidence), protocol, approve, show or run');
}

runMain('research', main);
