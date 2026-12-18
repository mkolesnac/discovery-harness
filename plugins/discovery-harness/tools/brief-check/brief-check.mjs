#!/usr/bin/env node
/**
 * brief-check — checks a brief against the publishing rules, or a page's text against
 * its brief.
 *
 *   discovery-harness brief-check <slug> [--fetch]
 *       the brief's rules (lib/brief.mjs → checkBrief): every claim rests on a section
 *       of the product record or on an outside source with the date it was read; a number
 *       resting on a fact is in that fact; no rating or quote rests on a fact; something
 *       only this product can say. With --fetch, each outside source must also answer,
 *       and hold the numbers of the claims that rest on it.
 *   discovery-harness brief-check <slug> --page <file>
 *       a page's text (the draft, or the page as built, as text): every
 *       number, rating and quote it states is in one of the brief's claims
 *
 * Prints one problem per line, or "ok". Exit 0 ok · 1 problems · 2 used wrongly ·
 * 3 no settings file.
 *
 * Tested by `brief-check.test.mjs`.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { checkBrief, checkPage, numbersIn, parseBrief } from '../../lib/brief.mjs';
import { resolveSite } from '../../lib/config.mjs';
import { HarnessError, UsageError } from '../../lib/errors.mjs';
import { request } from '../../lib/net.mjs';
import { config, parseFlags, runMain } from '../../lib/tool.mjs';
import { briefsDir, factSectionsOf } from '../brief/briefStore.mjs';

async function sourceProblems(claims) {
  const out = [];
  const byUrl = new Map();
  for (const c of claims.filter((x) => x.source)) (byUrl.get(c.source.url) ?? byUrl.set(c.source.url, []).get(c.source.url)).push(c);
  for (const [url, cs] of byUrl) {
    let res;
    try {
      res = await request({ url });
    } catch (err) {
      if (!(err instanceof HarnessError)) throw err;
      out.push(`the source ${url} does not answer (${err.message})`);
      continue;
    }
    if (res.status !== 200) {
      out.push(`the source ${url} answers ${res.status}`);
      continue;
    }
    for (const c of cs) for (const n of numbersIn(c.text)) if (!numbersIn(res.text).includes(n)) out.push(`the source ${url} does not hold ${n} ("${c.text.slice(0, 50)}")`);
  }
  return out;
}

async function main() {
  const { flags, positional } = parseFlags(process.argv.slice(2), { page: 'string', fetch: 'bool' });
  const [slug] = positional;
  if (!slug || positional.length > 1) throw new UsageError('usage: discovery-harness brief-check <slug> [--fetch | --page <file>]');
  const cfg = config();
  const path = join(briefsDir(cfg.projectRoot), `${slug}.md`);
  if (!existsSync(path)) throw new HarnessError(`there is no brief ${slug}`);
  const brief = parseBrief(readFileSync(path, 'utf8'));
  let problems;
  if (flags.page) {
    if (!existsSync(flags.page)) throw new HarnessError(`there is no page text at ${flags.page}`);
    problems = checkPage(readFileSync(flags.page, 'utf8'), brief);
  } else {
    problems = checkBrief(brief, { factSections: factSectionsOf(resolveSite(cfg)), product: cfg.product.name });
    if (flags.fetch) problems.push(...(await sourceProblems(brief.claims)));
  }
  console.log(problems.length ? problems.join('\n') : 'ok');
  return problems.length ? 1 : 0;
}

runMain('brief-check', main);
