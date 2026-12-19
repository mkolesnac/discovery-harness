/**
 * The briefs on disk, and what a brief's page has become: shared by `brief`, `gaps`
 * and `report`.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { parseBrief } from '../../lib/brief.mjs';
import { DEFAULTS } from '../../lib/defaults.mjs';
import { listWeeks, readWeek } from '../../lib/history.mjs';
import { sections } from '../../lib/records.mjs';
import { HarnessError } from '../../lib/errors.mjs';
import { lastFinalSearchWeek, shiftWeek, weekOf } from '../../lib/weeks.mjs';
import { recordsBySlug } from '../competitors/competitorsStore.mjs';
import { pageNumbers, quietLine, urlOf } from '../tune/tuneLib.mjs';
import { listTunings } from '../tune/tuneStore.mjs';

export function briefsDir(projectRoot) {
  return resolve(projectRoot, DEFAULTS.briefsPath);
}

/** Every brief of the project: [{ slug, path, …parsed }], oldest first. */
export function listBriefs(projectRoot) {
  const dir = briefsDir(projectRoot);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((n) => n.endsWith('.md'))
    .map((n) => ({ slug: n.slice(0, -3), path: join(dir, n), ...parseBrief(readFileSync(join(dir, n), 'utf8')) }))
    .sort((a, b) => (a.written ?? '').localeCompare(b.written ?? '') || a.slug.localeCompare(b.slug));
}

/** The weeks the ceiling on new pages counts, oldest first: this one and the `newPagesWeeks` − 1 before it. */
export function windowOf(today, weeks = DEFAULTS.newPagesWeeks) {
  const w = weekOf(today);
  return { from: shiftWeek(w, -(weeks - 1)), to: w, weeks };
}

/** How many briefs were first written in the window (a refresh is no new page), of those `pred` keeps. */
export function writtenInWindow(briefs, today, pred = () => true) {
  const { from, to } = windowOf(today);
  return briefs.filter((b) => b.written && weekOf(b.written) >= from && weekOf(b.written) <= to && pred(b)).length;
}

const days = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

/**
 * The pages added from a brief that moved nothing (`quietLine`): in the sitemap
 * `pageQuietWeeks` weeks, not shown in Google once over as many final search weeks, and
 * no answer to their question naming the product or citing them. Until each is
 * reworked (its brief refreshed, or a tuning brief written for it, within those weeks)
 * or retired, the site takes no new page: [{ route, why }].
 */
export function heldPages(cfg, briefs, today) {
  if (!cfg.siteUrl || !briefs.length) return [];
  const h = cfg.historyDir;
  const week = weekOf(today);
  const quiet = DEFAULTS.pageQuietWeeks;
  const lastFinal = lastFinalSearchWeek(today, DEFAULTS.searchLagDays);
  const span = listWeeks(h)
    .filter((w) => w <= lastFinal)
    .map((w) => [w, readWeek(h, w, 'search')])
    .filter(([, s]) => s?.final)
    .slice(-quiet);
  const takes = listWeeks(h).map((w) => [w, readWeek(h, w, 'index')]).filter(([, i]) => i);
  const ai = listWeeks(h).filter((w) => w <= week).reverse().map((w) => readWeek(h, w, 'ai')).find(Boolean) ?? null;
  const tunings = listTunings(cfg.projectRoot);
  const norm = (u) => (u || '').replace(/\/+$/, '') || '/';
  const out = [];
  for (const b of briefs) {
    if (b.refreshed && days(b.refreshed, today) < quiet * 7) continue;
    if (tunings.some((t) => t.route === b.route && (t.kind === 'retire' || (t.written && days(t.written, today) < quiet * 7)))) continue;
    const url = urlOf(cfg.siteUrl, b.route);
    const liveSince = takes.find(([, i]) => i.pages.some((p) => norm(p.url) === norm(url)))?.[0] ?? null;
    const answers = b.questionId && ai ? ai.results.filter((r) => r.question === b.questionId && !r.error).map((r) => ({ mentioned: r.mentioned, citesPage: (r.citedUrls || []).some((u) => norm(u) === norm(url)) })) : null;
    const why = quietLine({ liveSince, week, searchWeeks: span.map(([w]) => w), impressions: pageNumbers(span.map(([, s]) => s), url).impressions, answers, quietWeeks: quiet });
    if (why) out.push({ route: b.route, why });
  }
  return out;
}

/** The site's pages as this week's evidence read them (`gaps`, else `tune`): their routes, or null where neither ran. */
export function knownPages(historyDir, week) {
  const ev = readWeek(historyDir, week, 'gaps') ?? readWeek(historyDir, week, 'tuning');
  return ev?.pages ? ev.pages.map((p) => p.route) : null;
}

const norm = (u) => u.replace(/\/+$/, '') || '/';

/** The brief's page address on the live site, where an index take lists it; else null. */
export function liveUrl(brief, siteUrl, index) {
  if (!siteUrl || !index || !brief.route) return null;
  const want = norm(`${siteUrl.replace(/\/+$/, '')}${brief.route}`);
  return index.pages.find((p) => norm(p.url) === want)?.url ?? null;
}

/** What a comparison is checked against: the competitor records, the product, the day and the limits. */
export function comparisonContext(cfg, { factSections, today, comparisonsInWindow = 0 }) {
  return {
    factSections,
    records: recordsBySlug(cfg.projectRoot),
    product: cfg.product.name,
    today,
    maxDays: DEFAULTS.competitorLineMaxDays,
    minRows: DEFAULTS.comparisonMinRows,
    comparisonsInWindow,
    maxComparisons: DEFAULTS.maxComparisons,
    windowWeeks: DEFAULTS.newPagesWeeks,
  };
}

/** The product record's sections, for checking a brief's bases. */
export function factSectionsOf(site) {
  if (!site.facts || !existsSync(site.facts)) throw new HarnessError('there is no product record to check the brief against');
  return sections(readFileSync(site.facts, 'utf8'));
}

function git(args, cwd, env = {}) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

/**
 * Commits files onto a new branch made from HEAD, without touching the working tree,
 * the index or the branch checked out: `files` maps a path in the repository to the
 * path of its content on disk. Returns the branch's commit. Refuses a branch that
 * exists.
 */
export function commitToNewBranch(projectRoot, branch, files, message, tmpIndex) {
  try {
    git(['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`], projectRoot);
    throw new HarnessError(`the branch ${branch} exists already`);
  } catch (err) {
    if (err instanceof HarnessError) throw err;
  }
  const env = { GIT_INDEX_FILE: tmpIndex };
  git(['read-tree', 'HEAD'], projectRoot, env);
  for (const [path, from] of Object.entries(files)) {
    const blob = git(['hash-object', '-w', from], projectRoot);
    git(['update-index', '--add', '--cacheinfo', `100644,${blob},${path}`], projectRoot, env);
  }
  const tree = git(['write-tree'], projectRoot, env);
  const commit = git(['commit-tree', tree, '-p', 'HEAD', '-m', message], projectRoot);
  git(['update-ref', `refs/heads/${branch}`, commit], projectRoot);
  return commit;
}
