#!/usr/bin/env node
/**
 * native-check — a blind native reader for what the plugin drafts: does each line read as
 * written in the buyers' language from the start, or as carried over from another
 * language, or as written by a language model? Each line goes to its own fresh call of
 * the Claude Code CLI that sees only a brief, the line and the passage it stands in: no
 * tools, no settings, no project, no MCP server, nothing of the run or the writer. A line
 * the first run flags is read again until it has its runs, and a majority decides. Every
 * paragraph of three sentences or more is also read whole, the same blind way, for its
 * rhythm alone: does it run flat, its sentences of one length and one build?
 *
 *   discovery-harness native-check text <file|-> --kind <page|mention|post|changelog|question>
 *       [--lang <code>] [--runs <n>] [--model <id>] [--max-requests <n>] [--concurrency <n>]
 *       [--previous <earlier.json>] [--out <result.json>] [--json] [--print-brief]
 *       reads a Markdown text: every heading whole, every paragraph and list item sentence
 *       by sentence (under `question`, every question whole; a question set's table is
 *       read by its last column). Prints, per line that does not pass, FAIL (most runs
 *       found it carried over, or most found it generated) or edit (most would change it
 *       materially), with a literal English back-translation, the words that give it
 *       away and every distinct rewrite with its count; then, per paragraph whose rhythm
 *       most runs found flat, FLAT with what makes it so and its rewrites; then the calls
 *       and what they would cost at API list prices. `--previous` keeps the verdicts of
 *       an earlier read (its `--out`) for every line whose words and passage, and every
 *       paragraph whose words and heading, did not change, so a rewrite is read alone.
 *       `--print-brief` prints the readers' briefs and sends nothing.
 *       The language is the settings' `language` unless `--lang` names another.
 *   discovery-harness native-check examples [--lang <code>] [--fetch] [--json]
 *       the native examples file for the language (`nativeExamplesPath/<code>.md`):
 *       whether it is there, its pages and passages, its problems against the form, and
 *       the reader's calibration. `--fetch` reads every page again and names each passage
 *       its page does not hold as quoted.
 *   discovery-harness native-check read <url>
 *       a page's prose as it renders, one block a line, for quoting passages from it
 *       (never from a summary of the page)
 *   discovery-harness native-check calibrate [--lang <code>] [--runs <n>] [--model <id>] [--json]
 *       reads up to `nativeCheck.calibrationLines` sentences of the native examples
 *       through the reader, and up to `nativeCheck.calibrationParagraphs` of its passages
 *       of three sentences or more through the rhythm reader, and keeps what it found
 *       under the state folder: a native sentence should not fail, nor a native passage
 *       read as flat, and one that does says the reader is too strict there
 *
 * Needs the `claude` CLI on the PATH, signed in (DISCOVERY_HARNESS_CLAUDE names another
 * program). On a Claude plan the calls draw on the plan; the cost printed is what they
 * would cost at API list prices.
 *
 * Exit 0 every line and paragraph passes (an edit alone is a pass), the examples hold, the
 * reader is calibrated · 1 a line fails or a paragraph is flat, the examples have problems, the reader is too strict, or a
 * read is over its cap · 2 used wrongly · 3 no settings file · 4 the reader could not be
 * asked for some line (no CLI, or a reply failed; the rest are printed).
 *
 * The pure half is lib/native.mjs; tested by `native-check.test.mjs`.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { resolveSite } from '../../lib/config.mjs';
import { DEFAULTS } from '../../lib/defaults.mjs';
import { HarnessError, UsageError } from '../../lib/errors.mjs';
import {
  TEXT_KINDS,
  calibrationLine,
  calibrationLines,
  calibrationParagraphs,
  checkExamples,
  foldRhythm,
  foldRuns,
  formatReading,
  languageName,
  lineKey,
  needsMoreRhythmRuns,
  needsMoreRuns,
  pageHolds,
  pageParagraphs,
  parseExamples,
  previousVerdicts,
  readerBrief,
  readerCall,
  readerLines,
  rhythmBrief,
  rhythmCall,
  rhythmKey,
  rhythmParagraphs,
  rhythmVerdictOf,
  textHash,
  verdictOf,
  worstCase,
} from '../../lib/native.mjs';
import { request } from '../../lib/net.mjs';
import { readRecord } from '../../lib/records.mjs';
import { config, parseFlags, runMain, todayFrom } from '../../lib/tool.mjs';

const SUBS = ['text', 'examples', 'read', 'calibrate'];
const NC = DEFAULTS.nativeCheck;

const readStdin = async () => {
  let s = '';
  for await (const chunk of process.stdin) s += chunk;
  return s;
};

const whole = (v, name, min = 1) => {
  if (v === undefined) return undefined;
  const n = Number(v);
  if (!Number.isInteger(n) || n < min) throw new UsageError(`--${name} takes a whole number of ${min} or more`);
  return n;
};

/** One blind call, started in the system's temporary folder so no project file is read in. */
function ask({ args, input }, spent) {
  const program = process.env.DISCOVERY_HARNESS_CLAUDE?.trim() || 'claude';
  return new Promise((done) => {
    let out = '';
    let err = '';
    let child;
    try {
      const script = /\.m?js$/.test(program);
      child = spawn(script ? process.execPath : program, script ? [program, ...args] : args, { cwd: tmpdir(), stdio: ['pipe', 'pipe', 'pipe'] });
    } catch (e) {
      done({ error: `could not start the claude CLI (${e.message})`, missing: true });
      return;
    }
    const timer = setTimeout(() => child.kill('SIGTERM'), NC.timeoutSeconds * 1000);
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.stdin.on('error', () => {});
    child.on('error', (e) => {
      clearTimeout(timer);
      done({ error: `could not start the claude CLI (${e.code === 'ENOENT' ? 'it is not on the PATH' : e.message})`, missing: true });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      spent.calls++;
      try {
        const data = JSON.parse(out);
        spent.usd += Number(data.total_cost_usd) || 0;
        done({ data });
      } catch {
        done({ error: `the CLI exited ${code} without a JSON result${err ? `: ${err.trim().slice(0, 200)}` : ''}` });
      }
    });
    child.stdin.end(input);
  });
}

async function mapLimit(items, limit, worker) {
  let next = 0;
  const lane = async () => {
    while (next < items.length) {
      const i = next++;
      await worker(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane));
}

/** What each reader is: how one item is asked, its reply read, whether its first run earns the rest, and its runs folded. */
const READERS = {
  line: { call: (model, brief, line) => readerCall({ model, brief, line }), parse: verdictOf, more: needsMoreRuns, fold: foldRuns },
  rhythm: { call: (model, brief, paragraph) => rhythmCall({ model, brief, paragraph }), parse: rhythmVerdictOf, more: needsMoreRhythmRuns, fold: foldRhythm },
};

/** Reads `items` through a reader: one run each, then the rest of the runs for each the first run flags; folded by majority. */
async function readItems(items, { reader, brief, model, runs, concurrency, spent }) {
  const R = READERS[reader];
  const entries = items.map((item) => ({ item, runs: [] }));
  let missing = false;
  const once = async (entry) => {
    const reply = await ask(R.call(model, brief, entry.item), spent);
    if (reply.missing) missing = true;
    if (reply.error) return entry.runs.push({ error: reply.error });
    try {
      entry.runs.push({ verdict: R.parse(reply.data, entry.item) });
    } catch (err) {
      entry.runs.push({ error: `the reply was not the verdict asked for (${err.message})` });
    }
  };
  await mapLimit(entries, concurrency, once);
  // Where no first run answered at all (no CLI, not signed in), the rest would fail the same way.
  if (!missing && entries.some((e) => e.runs[0]?.verdict)) {
    const more = entries.filter((e) => R.more(e.runs[0])).flatMap((e) => Array.from({ length: runs - 1 }, () => e));
    await mapLimit(more, concurrency, once);
  }
  return { folded: entries.map((e) => R.fold(e.item, e.runs)), missing };
}

/** What the brief says of the product and its readers, from the product record. */
function productContext(cfg) {
  const rec = readRecord(resolveSite(cfg).facts);
  const paragraph = rec.facts?.['In one paragraph'] || null;
  const readers = (rec.buyers || []).map((b) => `${b.name}: ${b.text.split('\n')[0]}`).join(' ').slice(0, 800) || null;
  return { product: cfg.product?.name || rec.product, paragraph, readers, market: cfg.market };
}

const examplesPathOf = (cfg, lang) => join(cfg.projectRoot, DEFAULTS.nativeExamplesPath, `${lang}.md`);
const calibrationPathOf = (cfg, lang) => join(cfg.stateDir, DEFAULTS.nativeStatePath, `calibration-${lang}.json`);

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

function examplesState(cfg, lang, model) {
  const path = examplesPathOf(cfg, lang);
  const text = existsSync(path) ? readFileSync(path, 'utf8') : null;
  const examplesHash = text === null ? null : textHash(text);
  const cal = readJson(calibrationPathOf(cfg, lang));
  return { path, text, examplesHash, cal, line: calibrationLine(cal, { lang, examplesHash, model }) };
}

function langOf(flags, cfg) {
  const lang = (flags.lang ?? cfg.language ?? '').toLowerCase();
  if (!/^[a-z]{2}$/.test(lang)) throw new UsageError('--lang takes an ISO 639-1 code, such as en or cs');
  return lang;
}

async function main() {
  const [sub, ...rest] = process.argv.slice(2);
  if (!SUBS.includes(sub)) throw new UsageError(`native-check takes ${SUBS.join(', ')}`);
  const { flags, positional } = parseFlags(rest, {
    kind: 'string', lang: 'string', runs: 'string', model: 'string', 'max-requests': 'string', concurrency: 'string',
    previous: 'string', out: 'string', json: 'bool', 'print-brief': 'bool', fetch: 'bool',
  });

  if (sub === 'read') {
    const [url] = positional;
    if (!url || !/^https?:\/\//.test(url)) throw new UsageError('native-check read takes the address of a page');
    const res = await request({ url });
    if (res.status !== 200) throw new HarnessError(`${url} answers ${res.status}`);
    process.stdout.write(`${pageParagraphs(res.text)}\n`);
    return 0;
  }

  const cfg = config();
  const lang = langOf(flags, cfg);
  const model = flags.model ?? NC.model;
  const runs = whole(flags.runs, 'runs') ?? NC.runs;
  const concurrency = whole(flags.concurrency, 'concurrency') ?? NC.concurrency;
  const state = examplesState(cfg, lang, model);

  if (sub === 'examples') {
    if (state.text === null) {
      const msg = `There are no native examples for ${languageName(lang)} yet (${state.path}).`;
      if (flags.json) process.stdout.write(`${JSON.stringify({ lang, path: state.path, exists: false, problems: [msg], calibration: state.line }, null, 2)}\n`);
      else process.stdout.write(`${msg}\n${state.line}\n`);
      return 1;
    }
    const ex = parseExamples(state.text);
    const problems = checkExamples(ex, { lang, ownDomains: cfg.product?.domains ?? [], today: todayFrom(), minPassages: NC.minPassages, minSites: NC.minSites, minChars: NC.minChars });
    if (flags.fetch) {
      for (const s of ex.sources) {
        if (!/^https:\/\//.test(s.url)) continue;
        let res;
        try {
          res = await request({ url: s.url });
        } catch (err) {
          problems.push(`${s.url} does not answer (${err.message})`);
          continue;
        }
        if (res.status !== 200) {
          problems.push(`${s.url} answers ${res.status}`);
          continue;
        }
        const page = pageParagraphs(res.text);
        s.passages.forEach((p, j) => {
          if (!pageHolds(page, p)) problems.push(`${s.url}: passage ${j + 1} is not on the page as quoted ("${p.slice(0, 60)}…")`);
        });
      }
    }
    const passages = ex.sources.reduce((a, s) => a + s.passages.length, 0);
    if (flags.json) {
      process.stdout.write(`${JSON.stringify({ lang, path: state.path, exists: true, pages: ex.sources.map((s) => ({ name: s.name, url: s.url, read: s.read, passages: s.passages.length })), passages, problems, calibration: state.line }, null, 2)}\n`);
    } else {
      process.stdout.write(`Native examples for ${languageName(lang)}: ${passages} passages from ${ex.sources.length} pages (${state.path}).\n`);
      for (const p of problems) process.stdout.write(`- ${p}\n`);
      process.stdout.write(`${state.line}\n`);
    }
    return problems.length ? 1 : 0;
  }

  if (sub === 'calibrate') {
    if (state.text === null) throw new HarnessError(`there are no native examples for ${languageName(lang)} yet (${state.path}): the reader is calibrated on them`);
    const ex = parseExamples(state.text);
    const problems = checkExamples(ex, { lang, ownDomains: cfg.product?.domains ?? [], today: todayFrom(), minPassages: NC.minPassages, minSites: NC.minSites, minChars: NC.minChars });
    if (problems.length) throw new HarnessError(`the native examples for ${languageName(lang)} have problems; \`native-check examples\` names them`, { details: problems });
    const context = productContext(cfg);
    const spent = { calls: 0, usd: 0 };
    const lines = calibrationLines(ex, NC.calibrationLines);
    const { folded, missing } = await readItems(lines, { reader: 'line', brief: readerBrief({ lang, kind: 'page', ...context }), model, runs, concurrency, spent });
    const passages = missing ? [] : calibrationParagraphs(ex, NC.rhythmMinSentences, NC.calibrationParagraphs);
    const rhythm = await readItems(passages, { reader: 'rhythm', brief: rhythmBrief({ lang, kind: 'page', ...context }), model, runs, concurrency, spent });
    const errors = [...folded, ...rhythm.folded].filter((l) => l.verdict === 'error');
    if (missing || rhythm.missing || errors.length) {
      process.stderr.write(`native-check: the reader could not be asked: ${errors[0]?.error}\n`);
      return 4;
    }
    const failed = folded.filter((l) => l.verdict === 'fail').map((l) => ({ text: l.text, carriedOver: l.carriedOver, generated: l.generatedWords }));
    const flat = rhythm.folded.filter((x) => x.verdict === 'flat').map((x) => ({ text: x.text, flat: x.flatWords }));
    const cal = { lang, model, date: todayFrom(), examplesHash: state.examplesHash, read: folded.length, failed, rhythmRead: rhythm.folded.length, flat, spent };
    mkdirSync(join(cfg.stateDir, DEFAULTS.nativeStatePath), { recursive: true });
    writeFileSync(calibrationPathOf(cfg, lang), `${JSON.stringify(cal, null, 2)}\n`);
    const line = calibrationLine(cal, { lang, examplesHash: state.examplesHash, model });
    if (flags.json) process.stdout.write(`${JSON.stringify({ ...cal, calibration: line }, null, 2)}\n`);
    else {
      process.stdout.write(`${line}\n`);
      for (const f of failed) process.stdout.write(`- failed, though native: ${f.text}\n`);
      for (const f of flat) process.stdout.write(`- read as flat, though native: ${f.text}\n`);
      process.stdout.write(`Spent: ${spent.calls} calls · $${spent.usd.toFixed(2)} at API list prices · ${model}\n`);
    }
    return failed.length || flat.length ? 1 : 0;
  }

  // text
  const kind = flags.kind;
  if (!kind || !(kind in TEXT_KINDS)) throw new UsageError(`native-check text needs --kind, one of ${Object.keys(TEXT_KINDS).join(', ')}`);
  const context = productContext(cfg);
  const brief = readerBrief({ lang, kind, ...context });
  const paragraphBrief = rhythmBrief({ lang, kind, ...context });
  if (flags['print-brief']) {
    process.stdout.write(`${brief}\n${kind === 'question' ? '' : `\n── The rhythm reader's brief ──\n\n${paragraphBrief}\n`}`);
    return 0;
  }
  const [file] = positional;
  if (!file) throw new UsageError('native-check text takes the file to read, or - for stdin');
  let text;
  try {
    text = file === '-' ? await readStdin() : readFileSync(resolve(file), 'utf8');
  } catch (err) {
    throw new HarnessError(`cannot read ${file} (${err.message})`);
  }
  const lines = readerLines(text, kind).map((l) => ({ ...l, key: lineKey(l, lang, kind) }));
  if (!lines.length) throw new HarnessError(`${file} holds no line to read`);
  const paragraphs = rhythmParagraphs(text, kind, NC.rhythmMinSentences).map((x) => ({ ...x, key: rhythmKey(x, lang, kind) }));
  const previous = flags.previous ? readJson(resolve(flags.previous)) : null;
  const kept = previousVerdicts(previous);
  const keptParagraphs = previousVerdicts(previous, 'paragraphs');
  const toRead = lines.filter((l) => !kept.has(l.key));
  const paragraphsToRead = paragraphs.filter((x) => !keptParagraphs.has(x.key));
  const maxRequests = whole(flags['max-requests'], 'max-requests') ?? NC.maxRequests;
  const worst = worstCase(toRead.length + paragraphsToRead.length, runs);
  if (worst > maxRequests) {
    const what = `${toRead.length} lines${paragraphsToRead.length ? ` and ${paragraphsToRead.length} paragraph${paragraphsToRead.length === 1 ? '' : 's'}` : ''}`;
    throw new HarnessError(
      `${what} × up to ${runs} runs could send ${worst} requests, over the cap of ${maxRequests}: read the text in parts (each with its own --out), or pass --max-requests deliberately`,
    );
  }
  const spent = { calls: 0, usd: 0 };
  const { folded } = await readItems(toRead, { reader: 'line', brief, model, runs, concurrency, spent });
  const rhythm = await readItems(paragraphsToRead, { reader: 'rhythm', brief: paragraphBrief, model, runs, concurrency, spent });
  const byKey = new Map(folded.map((l, i) => [toRead[i].key, { ...l, key: toRead[i].key }]));
  const paragraphByKey = new Map(rhythm.folded.map((x, i) => [paragraphsToRead[i].key, { ...x, key: paragraphsToRead[i].key }]));
  const result = {
    lang,
    kind,
    model,
    runs,
    read: todayFrom(),
    reused: lines.length - toRead.length,
    reusedParagraphs: paragraphs.length - paragraphsToRead.length,
    spent,
    calibration: state.line,
    lines: lines.map((l) => (byKey.has(l.key) ? byKey.get(l.key) : { ...kept.get(l.key), n: l.n, key: l.key })),
    paragraphs: paragraphs.map((x) => (paragraphByKey.has(x.key) ? paragraphByKey.get(x.key) : { ...keptParagraphs.get(x.key), p: x.p, lines: x.lines, key: x.key })),
  };
  if (flags.out) writeFileSync(resolve(flags.out), `${JSON.stringify(result, null, 2)}\n`);
  if (flags.json) process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  else process.stdout.write(`${formatReading(result, { calibration: state.line })}\n`);
  if ([...result.lines, ...result.paragraphs].some((l) => l.verdict === 'error')) return 4;
  if (result.lines.some((l) => l.verdict === 'fail') || result.paragraphs.some((x) => x.verdict === 'flat')) return 1;
  return 0;
}

runMain('native-check', main);
