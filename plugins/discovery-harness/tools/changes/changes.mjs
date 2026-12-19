#!/usr/bin/env node
/**
 * changes — the app's notable changes (part 6): a changelog entry for each release,
 * written from its real commits, and, rarely, an article about a change that answers a
 * buyer question in depth, illustrated with screenshots of the real app.
 * Nothing is published: each entry and article leaves on a branch.
 *
 *   discovery-harness changes
 *       the releases with no entry yet, as JSON, kept as <history>/<week>/changes.json:
 *       with version tags, each tag after the newest one written (the first time, the
 *       newest tag alone); with none, each ended week (the first time, the last
 *       `changeStartWeeks` weeks as one). Each release lists its commits under the
 *       app's folder (`appRoot`), newest first: the message, the date, the files and
 *       their part (code, test, deps, ci, docs, tooling), whether it is likely internal,
 *       the words it adds that a user may read, and its diff, trimmed
 *   discovery-harness changes save < picks.json
 *       keeps the run's picks for the week: a JSON list of {"release", "notable":
 *       [commits], "article": <commit> | null, "question": <question id>}; the notable
 *       commits change code a buyer uses, at most `maxChangesPerEntry` a release; an
 *       article answers a buyer question of the set, and the articles are at most
 *       `maxArticles` over `newPagesWeeks` weeks, within `maxNewPages`. Ceilings, never
 *       targets: an empty list is a fine week
 *   discovery-harness changes write [--date <YYYY-MM-DD>] < entry.json
 *       writes discovery/changelog/<release>.md from {"release", "title", "changes":
 *       [{"text", "commits": [<commit>…], "fact"}]}: every change rests on commits of the
 *       release, and a number in it is in them or in its fact (lib/change.mjs); refuses
 *       an entry that breaks a rule, naming each
 *   discovery-harness changes list [--json]
 *       every entry and every article about a change, with its screenshots taken or not
 *   discovery-harness changes shoot <brief slug>
 *       takes the screenshots an article's brief names, from the running app at
 *       `appUrl` (never production), with a Chrome, Chromium, Edge or Brave on this
 *       machine (DISCOVERY_HARNESS_BROWSER names another), headless and in a fresh empty
 *       profile; the app's checkout must hold each screenshot's commit. Kept under
 *       <state>/screenshots/<slug>/, outside git, until the branch
 *   discovery-harness changes draft-branch <slug> [--draft <file>]
 *       puts a changelog entry, or with --draft an article (its brief, the draft of its
 *       text and its screenshots, at discovery/drafts/<slug>/), on a new branch,
 *       discovery/change-<slug>-<date>, made from HEAD, without touching the working
 *       tree or the branch checked out; refuses a draft `brief-check --page` would
 *       fail, or one whose screenshots are not all taken
 *
 * Exit 0 done · 1 a rule broken, nothing to read, or the branch exists · 2 used wrongly
 * · 3 no settings file.
 *
 * Tested by `changes.test.mjs`.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';

import { appUrlProblem, findBrowser } from '../../lib/app.mjs';
import { takeScreenshots } from '../../lib/browser.mjs';
import { checkPage, parseBrief } from '../../lib/brief.mjs';
import { checkEntry, formatEntry, pendingReleases, releaseSlug } from '../../lib/change.mjs';
import { resolveSite } from '../../lib/config.mjs';
import { DEFAULTS } from '../../lib/defaults.mjs';
import { HarnessError, UsageError } from '../../lib/errors.mjs';
import { readWeek, writeJson, writeWeek } from '../../lib/history.mjs';
import { config, parseFlags, runMain, todayFrom } from '../../lib/tool.mjs';
import { weekOf } from '../../lib/weeks.mjs';
import { parseQuestions } from '../../lib/questions.mjs';
import { briefsDir, commitToNewBranch, factSectionsOf, listBriefs, writtenInWindow } from '../brief/briefStore.mjs';
import { checkPicks, endedWeeks, keptRelease } from './changesLib.mjs';
import { appHead, appRepo, changeBranch, changelogDir, holds, listEntries, releaseCommits, screenshotsDir, takenShot, versionTags } from './changesStore.mjs';

const readStdin = async () => {
  let s = '';
  for await (const chunk of process.stdin) s += chunk;
  return s;
};

const readJson = async (what) => {
  try {
    return JSON.parse(await readStdin());
  } catch {
    throw new UsageError(`changes ${what}: stdin is not JSON`);
  }
};

/** The releases with no entry yet, each with its commits in full. */
function evidence(cfg, today) {
  const repo = appRepo(cfg);
  const written = listEntries(cfg.projectRoot).map((e) => e.release);
  const tags = versionTags(repo);
  const pending = pendingReleases({ tags, written, lastWeeks: endedWeeks(weekOf(today), written, DEFAULTS.changeStartWeeks), startWeeks: DEFAULTS.changeStartWeeks });
  const releases = pending.map((r) => ({ ...r, slug: releaseSlug(r.name), ...releaseCommits(repo, r) })).filter((r) => r.tag || r.commits.length);
  return { repo, tags, releases };
}

/** Articles the window still takes: within `maxArticles`, and within `maxNewPages` with every other new page. */
const articlesLeft = (briefs, today) => Math.max(0, Math.min(DEFAULTS.maxArticles - writtenInWindow(briefs, today, (b) => !!b.change), DEFAULTS.maxNewPages - writtenInWindow(briefs, today)));

async function main() {
  const [sub, ...rest] = process.argv.slice(2);
  const { flags, positional } = parseFlags(sub && !sub.startsWith('--') ? rest : process.argv.slice(2), { json: 'bool', date: 'string', draft: 'string' });
  const cfg = config();
  const today = flags.date ?? todayFrom();
  if (flags.date && !/^\d{4}-\d{2}-\d{2}$/.test(flags.date)) throw new UsageError('--date takes YYYY-MM-DD');
  const week = weekOf(today);

  if (!sub || sub.startsWith('--')) {
    if (positional.length) throw new UsageError(`unexpected argument "${positional[0]}"`);
    const { repo, tags, releases } = evidence(cfg, today);
    const kept = readWeek(cfg.historyDir, week, 'changes');
    writeWeek(cfg.historyDir, week, 'changes', { takenAt: today, tagged: tags.length > 0, releases: releases.map(keptRelease), picks: kept?.picks ?? null });
    const briefs = listBriefs(cfg.projectRoot);
    console.log(
      JSON.stringify(
        {
          app: relative(cfg.projectRoot, repo.dir) || '.',
          tagged: tags.length > 0,
          releases: releases.map((r) => ({ name: r.name, slug: r.slug, tag: r.tag, from: r.from ?? null, date: r.date, ...(r.since ? { since: r.since, until: r.until } : {}), more: r.more, commits: r.commits.map(({ added, ...c }) => c) })),
          cap: {
            note: 'Ceilings, never targets: a release with nothing a buyer notices gets no entry, and a change that answers no buyer question gets no article.',
            maxChangesPerEntry: DEFAULTS.maxChangesPerEntry,
            articles: DEFAULTS.maxArticles,
            weeks: DEFAULTS.newPagesWeeks,
            articlesLeft: articlesLeft(briefs, today),
          },
        },
        null,
        2,
      ),
    );
    return 0;
  }

  if (sub === 'save') {
    const kept = readWeek(cfg.historyDir, week, 'changes');
    if (!kept) throw new HarnessError('there is no evidence this week yet: run `discovery-harness changes` first');
    const picks = await readJson('save');
    const set = existsSync(cfg.questionsPath) ? parseQuestions(readFileSync(cfg.questionsPath, 'utf8')) : { questions: [] };
    const errors = checkPicks(picks, { releases: kept.releases, maxChanges: DEFAULTS.maxChangesPerEntry, articlesLeft: articlesLeft(listBriefs(cfg.projectRoot), today), questionIds: set.questions.map((q) => q.id) });
    if (errors.length) throw new HarnessError('the picks were not saved:', { details: errors });
    writeWeek(cfg.historyDir, week, 'changes', { ...kept, picks });
    console.log(`saved ${picks.length} release(s) to write this week`);
    return 0;
  }

  if (sub === 'write') {
    if (positional.length) throw new UsageError(`unexpected argument "${positional[0]}"`);
    const e = await readJson('write');
    const { releases } = evidence(cfg, today);
    const release = releases.find((r) => r.name === e.release) ?? null;
    const commits = new Map((release?.commits || []).map((c) => [c.sha, c]));
    const entries = listEntries(cfg.projectRoot);
    const errors = checkEntry(e, { release, commits, factSections: factSectionsOf(resolveSite(cfg)), maxChanges: DEFAULTS.maxChangesPerEntry, writtenReleases: entries.map((x) => x.release) });
    if (errors.length) throw new HarnessError('the entry was not written:', { details: errors });
    const full = (name) => [...commits.values()].find((c) => c.sha === name || c.sha.startsWith(name)).sha;
    const dir = changelogDir(cfg.projectRoot);
    mkdirSync(dir, { recursive: true });
    const path = join(dir, `${release.slug}.md`);
    writeFileSync(path, formatEntry({ ...e, changes: e.changes.map((c) => ({ ...c, commits: c.commits.map(full) })) }, { product: cfg.product.name, release, commits, written: today, language: cfg.language }));
    console.log(`wrote the changelog entry for ${release.name} (${relative(cfg.projectRoot, path)})`);
    return 0;
  }

  if (sub === 'list') {
    const entries = listEntries(cfg.projectRoot).map((e) => ({ slug: e.slug, release: e.release, released: e.released, written: e.written, changes: e.changes.length }));
    const articles = listBriefs(cfg.projectRoot)
      .filter((b) => b.change)
      .map((b) => ({ slug: b.slug, route: b.route, release: b.change.release, written: b.written, screenshots: b.change.screenshots.map((s) => ({ name: s.name, taken: takenShot(cfg.stateDir, b.slug, s.name)?.takenAt ?? null })) }));
    if (flags.json) console.log(JSON.stringify({ entries, articles }, null, 2));
    else {
      const lines = [
        ...entries.map((e) => `entry    ${e.release}  released ${e.released}, ${e.changes} change(s)`),
        ...articles.map((a) => `article  ${a.route}  (${a.release})  screenshots ${a.screenshots.filter((s) => s.taken).length} of ${a.screenshots.length} taken`),
      ];
      console.log(lines.length ? lines.join('\n') : 'no changelog entries or articles yet');
    }
    return 0;
  }

  if (sub === 'shoot') {
    const [slug] = positional;
    if (!slug) throw new UsageError('usage: discovery-harness changes shoot <brief slug>');
    const briefPath = join(briefsDir(cfg.projectRoot), `${slug}.md`);
    if (!existsSync(briefPath)) throw new HarnessError(`there is no brief ${slug}`);
    const b = parseBrief(readFileSync(briefPath, 'utf8'));
    if (!b.change?.screenshots.length) throw new HarnessError(`the brief ${slug} names no screenshots`);
    if (!cfg.appUrl) throw new HarnessError('the settings name no address where a demo copy of the app runs (appUrl): the weekly run asks for it');
    const problem = appUrlProblem(cfg.appUrl, cfg.product.domains);
    if (problem) throw new HarnessError(problem);
    const repo = appRepo(cfg);
    const head = appHead(repo);
    const missing = b.change.screenshots.filter((s) => !holds(repo, s.commit, head));
    if (missing.length) throw new HarnessError("the app's checkout does not hold the change yet, so its screens would not show it:", { details: missing.map((s) => `${s.name}: ${s.commit} is not in ${head.slice(0, 7)}; check out a revision that has it and start the app again`) });
    const browser = findBrowser(process.env);
    if (!browser) throw new HarnessError('no Chrome, Chromium, Edge or Brave is installed to take the screenshots (DISCOVERY_HARNESS_BROWSER may name one)');
    const base = cfg.appUrl.replace(/\/+$/, '');
    const shots = b.change.screenshots.map((s) => ({ ...s, url: `${base}${s.path}` }));
    const taken = await takeScreenshots(browser, shots, { size: DEFAULTS.screenshotSize, timeoutSeconds: DEFAULTS.browserTimeoutSeconds });
    const dir = screenshotsDir(cfg.stateDir, slug);
    mkdirSync(dir, { recursive: true });
    for (const t of taken) {
      const s = shots.find((x) => x.name === t.name);
      writeFileSync(join(dir, t.name), t.png);
      writeJson(join(dir, `${t.name.replace(/\.png$/, '')}.json`), { name: s.name, url: s.url, path: s.path, commit: s.commit, appHead: head, takenAt: today, browser: browser.name, size: DEFAULTS.screenshotSize });
      console.log(`took ${t.name} of ${s.url} (${relative(cfg.projectRoot, join(dir, t.name))})`);
    }
    return 0;
  }

  if (sub === 'draft-branch') {
    const [slug] = positional;
    if (!slug) throw new UsageError('usage: discovery-harness changes draft-branch <slug> [--draft <file>]');
    const files = {};
    let message;
    if (!flags.draft) {
      const entry = listEntries(cfg.projectRoot).find((e) => e.slug === slug);
      if (!entry) throw new HarnessError(`there is no changelog entry ${slug} (an article takes --draft)`);
      files[`${DEFAULTS.changelogPath}/${slug}.md`] = entry.path;
      message = `The changelog entry for ${entry.release}`;
    } else {
      const briefPath = join(briefsDir(cfg.projectRoot), `${slug}.md`);
      if (!existsSync(briefPath)) throw new HarnessError(`there is no brief ${slug}`);
      if (!existsSync(flags.draft)) throw new HarnessError(`there is no draft at ${flags.draft}`);
      const b = parseBrief(readFileSync(briefPath, 'utf8'));
      if (!b.change) throw new HarnessError(`the brief ${slug} is about no app change: \`brief draft-branch\` puts it on a branch`);
      const problems = checkPage(readFileSync(flags.draft, 'utf8'), b);
      for (const s of b.change.screenshots) {
        const t = takenShot(cfg.stateDir, slug, s.name);
        if (!t) problems.push(`${s.name} is not taken yet: \`discovery-harness changes shoot ${slug}\``);
        else if (t.commit !== s.commit || t.path !== s.path) problems.push(`${s.name} was taken of ${t.path} at ${t.commit}, and the brief now asks for ${s.path} at ${s.commit}: take it again`);
        else files[`${DEFAULTS.draftsPath}/${slug}/${s.name}`] = t.file;
      }
      if (problems.length) throw new HarnessError('the article is not ready for its branch:', { details: problems });
      files[`${DEFAULTS.briefsPath}/${slug}.md`] = briefPath;
      files[`${DEFAULTS.draftsPath}/${slug}.md`] = flags.draft;
      message = `A draft of the article about ${b.change.release}: ${b.question}`;
    }
    const tmp = mkdtempSync(join(tmpdir(), 'dsh-index-'));
    try {
      const branch = changeBranch(slug, today);
      const commit = commitToNewBranch(cfg.projectRoot, branch, files, message, join(tmp, 'index'));
      console.log(`put ${Object.keys(files).length} file(s) on ${branch} (${commit.slice(0, 7)})`);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
    return 0;
  }

  throw new UsageError('changes takes nothing (the evidence), save, write, list, shoot or draft-branch');
}

runMain('changes', main);
