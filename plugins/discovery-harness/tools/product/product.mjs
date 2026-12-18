#!/usr/bin/env node
/**
 * product — the product record: what the product does, for whom, and in which market
 * (lib/product.mjs says its form). The buyer questions and the page briefs rest on it.
 *
 *   discovery-harness product show [--json]
 *       the record's path, and the product's name, paragraph and buyers as read there
 *   discovery-harness product sources
 *       what a first draft is read from, as JSON: the repository's README, its package
 *       manifest's name and description, and the Markdown files under docs/ by name
 *   discovery-harness product write [--date <YYYY-MM-DD>] < product.json
 *       writes the record from a JSON object {"name", "paragraph", "does": [], "never":
 *       [], "buyers": [{"name", "text", "market"}]} on stdin; refuses a record with
 *       problems, naming each
 *
 * Runs before the settings exist: the record is at `productRecord` in the settings, or
 * at the default path where there are none.
 *
 * Exit 0 done · 1 the record has problems · 2 used wrongly.
 *
 * Tested by `product.test.mjs`.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

import { readSettings } from '../../lib/config.mjs';
import { DEFAULTS } from '../../lib/defaults.mjs';
import { HarnessError, UsageError } from '../../lib/errors.mjs';
import { checkProduct, formatProduct, parseProduct } from '../../lib/product.mjs';
import { projectContext } from '../../lib/projectRoot.mjs';
import { PLUGIN_ROOT, parseFlags, runMain, todayFrom } from '../../lib/tool.mjs';
import { draftSources } from './productLib.mjs';

/** The record's path: the settings', or the default. */
function recordPath(ctx) {
  const got = readSettings(ctx.settingsPath, PLUGIN_ROOT);
  return resolve(ctx.projectRoot, got.settings?.productRecord ?? DEFAULTS.productPath);
}

const readStdin = async () => {
  let s = '';
  for await (const chunk of process.stdin) s += chunk;
  return s;
};

async function main() {
  const [sub, ...rest] = process.argv.slice(2);
  const { flags, positional } = parseFlags(rest, { json: 'bool', date: 'string' });
  if (positional.length) throw new UsageError(`unexpected argument "${positional[0]}"`);
  const ctx = projectContext();
  const path = recordPath(ctx);
  const rel = relative(ctx.projectRoot, path);

  if (sub === 'show') {
    const text = existsSync(path) ? readFileSync(path, 'utf8') : null;
    const parsed = text ? parseProduct(text) : null;
    const out = { path, exists: !!text, name: parsed?.name ?? null, confirmed: parsed?.confirmed ?? null, paragraph: parsed?.paragraph ?? null, buyers: (parsed?.buyers ?? []).map((b) => ({ name: b.name, market: b.market })) };
    if (flags.json) console.log(JSON.stringify(out, null, 2));
    else if (!text) console.log(`no product record yet (${rel})`);
    else console.log(`${out.name ?? 'unnamed product'}: product record ${rel}, confirmed ${out.confirmed ?? 'on no date'}, ${out.buyers.length} kind(s) of buyer`);
    return 0;
  }

  if (sub === 'sources') {
    const readme = ['README.md', 'readme.md', 'README'].map((n) => join(ctx.projectRoot, n)).find(existsSync);
    const pkg = join(ctx.projectRoot, 'package.json');
    const docs = join(ctx.projectRoot, 'docs');
    const listMd = (dir) => (existsSync(dir) ? readdirSync(dir, { recursive: true }).filter((f) => String(f).endsWith('.md')).map((f) => relative(ctx.projectRoot, join(dir, String(f)))).sort() : []);
    let manifest = null;
    try {
      manifest = existsSync(pkg) ? JSON.parse(readFileSync(pkg, 'utf8')) : null;
    } catch {
      // a manifest that is not JSON says nothing
    }
    console.log(JSON.stringify(draftSources({ readme: readme ? readFileSync(readme, 'utf8') : null, manifest, docs: listMd(docs) }), null, 2));
    return 0;
  }

  if (sub === 'write') {
    if (flags.date && !/^\d{4}-\d{2}-\d{2}$/.test(flags.date)) throw new UsageError('--date takes YYYY-MM-DD');
    let input;
    try {
      input = JSON.parse(await readStdin());
    } catch {
      throw new UsageError('product write: stdin is not JSON: give {"name", "paragraph", "does", "never", "buyers"}');
    }
    const record = { name: input.name, paragraph: input.paragraph, does: input.does || [], never: input.never || [], buyers: (input.buyers || []).map((b) => ({ ...b, market: (b.market || '').toLowerCase() })) };
    const errors = checkProduct(record);
    if (errors.length) throw new HarnessError('the product record was not written:', { details: errors });
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, formatProduct({ ...record, confirmed: flags.date ?? todayFrom() }));
    console.log(`wrote the product record for ${record.name} (${rel})`);
    return 0;
  }

  throw new UsageError('product takes show, sources or write');
}

runMain('product', main);
