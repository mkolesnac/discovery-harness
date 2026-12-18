/**
 * The plugin's docs by name: `docs/weekly.md` is `weekly`. A consuming project's own
 * commands read a doc through `discovery-harness docs path <name>`, since they cannot
 * use ${CLAUDE_PLUGIN_ROOT}.
 */
import { existsSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

import { HarnessError } from './errors.mjs';

export function docsDir(pluginRoot) {
  return join(pluginRoot, 'docs');
}

/** Every doc name, sorted. */
export function listDocs(pluginRoot) {
  const root = docsDir(pluginRoot);
  if (!existsSync(root)) return [];
  const out = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && entry.name.endsWith('.md')) out.push(relative(root, full).slice(0, -3).split(sep).join('/'));
    }
  };
  walk(root);
  return out.sort();
}

/** The absolute path of a doc; `name` may carry the .md suffix. */
export function docPath(pluginRoot, name) {
  const clean = name.replace(/\.md$/, '').replace(/^\/+/, '').replace(/^docs\//, '');
  if (!clean || clean.split('/').some((part) => part === '..' || part === '.' || part === '')) {
    throw new HarnessError(`not a doc name: "${name}" (names look like weekly or settings)`, { exitCode: 2 });
  }
  const path = join(docsDir(pluginRoot), `${clean}.md`);
  if (!existsSync(path)) {
    const names = listDocs(pluginRoot);
    throw new HarnessError(`no doc "${clean}" (${names.length ? `known: ${names.join(', ')}` : 'the plugin has no docs yet'})`);
  }
  return path;
}
