/**
 * The research protocols on disk (part 7), and how many pieces the window has begun:
 * shared by `research`, `brief` and `report`.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { DEFAULTS } from '../../lib/defaults.mjs';
import { parseProtocol } from '../../lib/research.mjs';
import { windowOf, writtenInWindow } from '../brief/briefStore.mjs';
import { weekOf } from '../../lib/weeks.mjs';

export function researchDir(projectRoot) {
  return resolve(projectRoot, DEFAULTS.researchPath);
}

export function protocolPath(projectRoot, slug) {
  return join(researchDir(projectRoot), `${slug}.md`);
}

/** Every protocol of the project: [{ slug, path, text, …parsed }], oldest first. */
export function listProtocols(projectRoot) {
  const dir = researchDir(projectRoot);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((n) => n.endsWith('.md'))
    .map((n) => {
      const text = readFileSync(join(dir, n), 'utf8');
      return { ...parseProtocol(text), slug: n.slice(0, -3), path: join(dir, n), text };
    })
    .sort((a, b) => (a.written ?? '').localeCompare(b.written ?? '') || a.slug.localeCompare(b.slug));
}

/** The protocols first written in the window: each is a research piece begun. */
export function protocolsInWindow(protocols, today) {
  const { from, to } = windowOf(today);
  return protocols.filter((p) => p.written && weekOf(p.written) >= from && weekOf(p.written) <= to);
}

/** The new pages the window has taken: briefs written in it, and protocols begun in it whose page has no brief yet. */
export function pagesTaken(briefs, protocols, today, except = null) {
  const routes = new Set(briefs.map((b) => b.route));
  return writtenInWindow(briefs, today) + protocolsInWindow(protocols, today).filter((p) => p.slug !== except && !routes.has(p.route)).length;
}
