/**
 * The social post drafts on disk, outside git: `<state>/posts/<slug>.json` (the draft
 * and where it stands) and `<slug>.md` (the copy the owner reads); and what a post is
 * checked against: the newest index take, the watch list's weeks. Shared by `posts`
 * and `report`.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { DEFAULTS } from '../../lib/defaults.mjs';
import { listWeeks, readWeek, writeJson } from '../../lib/history.mjs';
import { formatPost } from '../../lib/post.mjs';
import { parseWatch } from '../../lib/watch.mjs';

export function postsDir(stateDir) {
  return join(stateDir, DEFAULTS.postsPath);
}

/** Every draft: [{ slug, …draft }], oldest first. */
export function listPosts(stateDir) {
  const dir = postsDir(stateDir);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((n) => n.endsWith('.json'))
    .map((n) => JSON.parse(readFileSync(join(dir, n), 'utf8')))
    .sort((a, b) => a.written.localeCompare(b.written) || a.slug.localeCompare(b.slug));
}

export function readPost(stateDir, slug) {
  const p = join(postsDir(stateDir), `${slug}.json`);
  return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null;
}

/** Writes the draft and its readable copy; returns the copy's path. */
export function savePost(stateDir, p, profile = null) {
  const dir = postsDir(stateDir);
  writeJson(join(dir, `${p.slug}.json`), p);
  const md = join(dir, `${p.slug}.md`);
  writeFileSync(md, formatPost(p, profile));
  return md;
}

/** The newest index take of the history, or null. */
export function newestIndex(historyDir) {
  for (const w of listWeeks(historyDir).reverse()) {
    const i = readWeek(historyDir, w, 'index');
    if (i) return i;
  }
  return null;
}

/** Every item the watch list's weeks hold, newest week first: [{ …item, week, sourceKind, verdict }]. */
export function watchItems(historyDir) {
  const out = [];
  for (const w of listWeeks(historyDir).reverse()) {
    const wk = readWeek(historyDir, w, 'watch');
    for (const i of wk?.items || []) out.push({ ...i, week: w, sourceKind: i.kind, verdict: wk.verdicts?.[i.id] ?? null });
  }
  return out;
}

/** The watch list as it stands, or null. */
export function readWatchList(projectRoot) {
  const p = resolve(projectRoot, DEFAULTS.watchPath);
  return existsSync(p) ? parseWatch(readFileSync(p, 'utf8')) : null;
}
