/**
 * The briefs on disk, and what a brief's page has become: shared by `brief`, `gaps`
 * and `report`.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { parseBrief } from '../../lib/brief.mjs';
import { DEFAULTS } from '../../lib/defaults.mjs';
import { sections } from '../../lib/records.mjs';
import { HarnessError } from '../../lib/errors.mjs';
import { weekOf } from '../../lib/weeks.mjs';
import { recordsBySlug } from '../competitors/competitorsStore.mjs';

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

/** How many briefs were written in a week. */
export function writtenIn(briefs, week) {
  return briefs.filter((b) => b.written && weekOf(b.written) === week).length;
}

const norm = (u) => u.replace(/\/+$/, '') || '/';

/** The brief's page address on the live site, where an index take lists it; else null. */
export function liveUrl(brief, siteUrl, index) {
  if (!siteUrl || !index || !brief.route) return null;
  const want = norm(`${siteUrl.replace(/\/+$/, '')}${brief.route}`);
  return index.pages.find((p) => norm(p.url) === want)?.url ?? null;
}

/** What a comparison is checked against: the competitor records, the product, the day and the limits. */
export function comparisonContext(cfg, { factSections, today, comparisonsThisWeek = 0 }) {
  return {
    factSections,
    records: recordsBySlug(cfg.projectRoot),
    product: cfg.product.name,
    today,
    maxDays: DEFAULTS.competitorLineMaxDays,
    minRows: DEFAULTS.comparisonMinRows,
    comparisonsThisWeek,
    maxPerWeek: DEFAULTS.maxComparisonsPerWeek,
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
