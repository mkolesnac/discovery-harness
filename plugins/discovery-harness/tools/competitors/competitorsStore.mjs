/**
 * The competitor records on disk, in the site's repository:
 * `discovery/competitors/<slug>.md` (lib/competitor.mjs says their form). Shared by
 * `competitors`, `brief`, `brief-check`, `gaps` and `report`.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { parseRecord } from '../../lib/competitor.mjs';
import { DEFAULTS } from '../../lib/defaults.mjs';
import { listWeeks, readWeek } from '../../lib/history.mjs';

export function competitorsDir(projectRoot) {
  return resolve(projectRoot, DEFAULTS.competitorsPath);
}

/** Every record: [{ slug, path, …parsed }], by name. */
export function listRecords(projectRoot) {
  const dir = competitorsDir(projectRoot);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((n) => n.endsWith('.md'))
    .map((n) => ({ slug: n.slice(0, -3), path: join(dir, n), ...parseRecord(readFileSync(join(dir, n), 'utf8')) }))
    .sort((a, b) => a.slug.localeCompare(b.slug));
}

/** The records by slug. */
export const recordsBySlug = (projectRoot) => new Map(listRecords(projectRoot).map((r) => [r.slug, r]));

/** The newest competitor check at or before `upTo`: { week, …competitors.json }, or null. */
export function newestCheck(historyDir, upTo) {
  for (const w of listWeeks(historyDir).reverse()) {
    if (upTo && w > upTo) continue;
    const c = readWeek(historyDir, w, 'competitors');
    if (c) return c;
  }
  return null;
}
