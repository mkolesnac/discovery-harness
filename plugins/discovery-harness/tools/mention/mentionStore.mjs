/**
 * The mention drafts on disk, outside git: `<state>/mentions/<slug>.json` (the draft and
 * where it stands), `<slug>.md` (the copy the owner reads) and `skipped.json` (the
 * places set aside, with why). Shared by `mention`, `places` and `report`.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { DEFAULTS } from '../../lib/defaults.mjs';
import { writeJson } from '../../lib/history.mjs';
import { formatMention } from '../../lib/mention.mjs';

export function mentionsDir(stateDir) {
  return join(stateDir, DEFAULTS.mentionsPath);
}

/** Every draft: [{ slug, …draft }], oldest first. */
export function listMentions(stateDir) {
  const dir = mentionsDir(stateDir);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((n) => n.endsWith('.json') && n !== 'skipped.json')
    .map((n) => JSON.parse(readFileSync(join(dir, n), 'utf8')))
    .sort((a, b) => a.written.localeCompare(b.written) || a.slug.localeCompare(b.slug));
}

export function readMention(stateDir, slug) {
  const p = join(mentionsDir(stateDir), `${slug}.json`);
  return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null;
}

/** Writes the draft and its readable copy; returns the copy's path. */
export function saveMention(stateDir, m) {
  const dir = mentionsDir(stateDir);
  writeJson(join(dir, `${m.slug}.json`), m);
  const md = join(dir, `${m.slug}.md`);
  writeFileSync(md, formatMention(m));
  return md;
}

/** The places set aside: [{ key, url, why, on }]. */
export function readSkipped(stateDir) {
  const p = join(mentionsDir(stateDir), 'skipped.json');
  return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : [];
}

export function writeSkipped(stateDir, list) {
  return writeJson(join(mentionsDir(stateDir), 'skipped.json'), list);
}
