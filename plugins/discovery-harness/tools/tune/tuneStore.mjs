/**
 * The tuning briefs on disk (part 5), and whether a refresh has been merged: shared by
 * `tune` and `report`.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { DEFAULTS } from '../../lib/defaults.mjs';
import { listWeeks, readWeek } from '../../lib/history.mjs';
import { parseTuning } from '../../lib/tuning.mjs';

export function tuningDir(projectRoot) {
  return resolve(projectRoot, DEFAULTS.tuningPath);
}

/** Every tuning brief of the project: [{ slug, path, …parsed }], oldest first. */
export function listTunings(projectRoot) {
  const dir = tuningDir(projectRoot);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((n) => n.endsWith('.md'))
    .map((n) => ({ slug: n.slice(0, -3), path: join(dir, n), ...parseTuning(readFileSync(join(dir, n), 'utf8')) }))
    .sort((a, b) => (a.written ?? '').localeCompare(b.written ?? '') || a.slug.localeCompare(b.slug));
}

/** The branch a tuning brief goes on. */
export const tuneBranch = (slug) => `discovery/tune-${slug}`;

const git = (args, cwd) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

/**
 * Whether a refresh's branch is merged into what is checked out: its branch is in
 * HEAD's history, or, where the branch was deleted after the merge, HEAD has a commit
 * since the brief was written that changed the refreshed page's draft.
 */
export function refreshMerged(projectRoot, t) {
  try {
    git(['rev-parse', '--verify', '--quiet', `refs/heads/${tuneBranch(t.slug)}`], projectRoot);
    try {
      git(['merge-base', '--is-ancestor', `refs/heads/${tuneBranch(t.slug)}`, 'HEAD'], projectRoot);
      return true;
    } catch {
      return false;
    }
  } catch {
    try {
      return git(['log', `--since=${t.written}T00:00:00`, '--format=%H', 'HEAD', '--', `${DEFAULTS.draftsPath}/${t.brief}.md`], projectRoot) !== '';
    } catch {
      return false;
    }
  }
}

/** The week each tuning brief's change was first seen live (`tune check`): slug → week. */
export function liveWeeks(historyDir) {
  const out = new Map();
  for (const w of listWeeks(historyDir)) for (const t of readWeek(historyDir, w, 'tuned')?.tunings || []) if (t.live && !out.has(t.slug)) out.set(t.slug, w);
  return out;
}

/** The newest `tune check` up to a week, or null. */
export function newestTuned(historyDir, upTo) {
  for (const w of listWeeks(historyDir).reverse()) if (w <= upTo) {
    const v = readWeek(historyDir, w, 'tuned');
    if (v) return v;
  }
  return null;
}
