#!/usr/bin/env node
/**
 * brief-check — checks a brief against the publishing rules, or a page's text against
 * its brief.
 *
 *   discovery-harness brief-check <slug> [--fetch]
 *       the brief's rules (lib/brief.mjs → checkBrief): every claim rests on a section
 *       of the product record or on an outside source with the date it was read; a number
 *       resting on a fact is in that fact; no rating or quote rests on a fact; something
 *       only this product can say; substance enough for a page of its own (`briefMinClaims`
 *       claims, `briefMinSourced` on outside sources, what answers the question now and
 *       what the page adds to it); a comparison's rows rest on the product record and on
 *       lines of the competitor's record, read at most `competitorLineMaxDays` before the
 *       brief was written. With --fetch, each outside source must also answer, and hold
 *       the numbers of the claims that rest on it.
 *   discovery-harness brief-check <slug> --page <file>
 *       a page's text (the draft, or the page as built, as text): every
 *       number, rating and quote it states is in one of the brief's claims; it says what
 *       only the product can say and what the page adds (most of each line's long words); on a
 *       comparison page, the date each competitor line was read is stated, and no
 *       ranking word ("best", "cheapest") is used that no sourced line uses
 *
 * Prints one problem per line, or "ok". Exit 0 ok · 1 problems · 2 used wrongly ·
 * 3 no settings file.
 *
 * Tested by `brief-check.test.mjs`.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { checkBrief, checkPage, parseBrief } from '../../lib/brief.mjs';
import { resolveSite } from '../../lib/config.mjs';
import { HarnessError, UsageError } from '../../lib/errors.mjs';
import { sourceProblems } from '../../lib/sources.mjs';
import { config, parseFlags, runMain } from '../../lib/tool.mjs';
import { checkComparison } from '../../lib/comparison.mjs';
import { briefsDir, comparisonContext, factSectionsOf } from '../brief/briefStore.mjs';
import { commitsNamed } from '../changes/changesStore.mjs';
import { DEFAULTS } from '../../lib/defaults.mjs';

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
    const factSections = factSectionsOf(resolveSite(cfg));
    const named = brief.change ? [...brief.change.claims.map((c) => c.change?.commit), ...brief.change.screenshots.map((x) => x.commit)].filter(Boolean) : [];
    // Where a page goes and how many there are were settled when it was written; what it says is checked again.
    problems = checkBrief(brief, { factSections, product: cfg.product.name, newPage: false, minClaims: DEFAULTS.briefMinClaims, minSourced: DEFAULTS.briefMinSourced, ...(brief.change ? { commits: commitsNamed(cfg, named), maxScreenshots: DEFAULTS.maxScreenshots } : {}) });
    // The day a comparison is checked on is the day it was written or refreshed: its lines' age counts to then.
    problems.push(...checkComparison(brief.compare, comparisonContext(cfg, { factSections, today: brief.refreshed ?? brief.written })));
    if (flags.fetch) problems.push(...(await sourceProblems([...brief.claims, ...(brief.adds || []), ...(brief.compare?.rows || []).map((r) => r.theirs)])));
  }
  console.log(problems.length ? problems.join('\n') : 'ok');
  return problems.length ? 1 : 0;
}

runMain('brief-check', main);
