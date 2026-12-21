/**
 * The measurement history, under <main tree>/.discovery-harness/history/ (git ignores
 * it). One folder per ISO week, holding what is known of that week:
 *
 *   <week>/search.json        that week's searches, pages and days (Search Console)
 *   <week>/index.json         each page's index status, taken during that week
 *   <week>/ai.json            each question × assistant, asked during that week, scored
 *   <week>/answers/<assistant>/<question id>.json   the raw answers, to score again
 *   <week>/candidates.json    the pages worth adding a run suggested that week (`gaps save`)
 *   <week>/places.json        the places worth a mention a run picked that week (`places save`)
 *   <week>/competitors.json   what a re-read of the competitor records' pages found (`competitors check`)
 *   <week>/tuning.json        the pages worth a fix, with why, and the run's picks (`tune`, `tune save`)
 *   <week>/tuned.json         whether each tuning brief's change is live (`tune check`)
 *   <week>/changes.json       the app's releases with no changelog entry yet, and the run's picks (`changes`, `changes save`)
 *   <week>/report.md          the report written during that week
 *   baseline.json             the week everything is compared against; written once
 *
 * docs/settings.md → „The history" describes each file.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { isWeek } from './weeks.mjs';

export const KINDS = ['search', 'index', 'ai'];

export function weekDir(historyDir, week) {
  return join(historyDir, week);
}

export function filePath(historyDir, week, kind) {
  return join(historyDir, week, `${kind}.json`);
}

export function readWeek(historyDir, week, kind) {
  const p = filePath(historyDir, week, kind);
  return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null;
}

export function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
  return path;
}

export function writeWeek(historyDir, week, kind, value) {
  return writeJson(filePath(historyDir, week, kind), value);
}

/** The weeks that have a folder, oldest first. */
export function listWeeks(historyDir) {
  if (!existsSync(historyDir)) return [];
  return readdirSync(historyDir).filter(isWeek).sort();
}

/** What each week holds: { week, search: bool, searchFinal: bool, index: bool, ai: bool }. */
export function inventory(historyDir) {
  return listWeeks(historyDir).map((week) => {
    const search = readWeek(historyDir, week, 'search');
    return {
      week,
      search: !!search,
      searchFinal: !!search?.final,
      index: existsSync(filePath(historyDir, week, 'index')),
      access: existsSync(filePath(historyDir, week, 'access')),
      ai: existsSync(filePath(historyDir, week, 'ai')),
      candidates: existsSync(filePath(historyDir, week, 'candidates')),
      places: existsSync(filePath(historyDir, week, 'places')),
      competitors: existsSync(filePath(historyDir, week, 'competitors')),
      tuning: existsSync(filePath(historyDir, week, 'tuning')),
      changes: existsSync(filePath(historyDir, week, 'changes')),
      watch: existsSync(filePath(historyDir, week, 'watch')),
      facts: existsSync(filePath(historyDir, week, 'facts')),
    };
  });
}

export function baselinePath(historyDir) {
  return join(historyDir, 'baseline.json');
}

export function readBaseline(historyDir) {
  const p = baselinePath(historyDir);
  return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null;
}

/** Writes the baseline unless there is one; returns the baseline that stands. */
export function setBaselineOnce(historyDir, baseline) {
  return readBaseline(historyDir) ?? (writeJson(baselinePath(historyDir), baseline), baseline);
}
