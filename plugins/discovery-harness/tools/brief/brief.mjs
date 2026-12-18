#!/usr/bin/env node
/**
 * brief — the page briefs (lib/brief.mjs says their form and their rules).
 *
 *   discovery-harness brief write [--date <YYYY-MM-DD>] < brief.json
 *       writes discovery/briefs/<slug>.md from a JSON object: {"question", "questionId",
 *       "buyer", "route", "searches": [{"query", "impressions", "page", "position"}],
 *       "claims": [{"text", "fact"} | {"text", "source": {"url", "read"}}], "unique":
 *       [{"text", "fact"}], "mustNot": [{"text", "fact"}], "links": {"to": [], "from": []},
 *       "title", "description"}; refuses a brief that breaks a rule, naming each, and a
 *       week past `maxPagesPerWeek`
 *   discovery-harness brief list [--json]
 *       every brief, with its question, route, date and whether its page is live (the
 *       newest index status lists its address)
 *   discovery-harness brief draft-branch <slug> --draft <file>
 *       puts the brief and the draft of the page's text
 *       (discovery/drafts/<slug>.md) on a new branch, discovery/page-<slug>, made from
 *       HEAD, without touching the working tree or the branch checked out; refuses a
 *       draft that `brief-check --page` would fail
 *
 * Exit 0 done · 1 a rule broken, or the branch exists · 2 used wrongly · 3 no settings
 * file.
 *
 * Tested by `brief.test.mjs`.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';

import { checkBrief, checkPage, formatBrief, parseBrief, slugOf } from '../../lib/brief.mjs';
import { resolveSite } from '../../lib/config.mjs';
import { DEFAULTS } from '../../lib/defaults.mjs';
import { HarnessError, UsageError } from '../../lib/errors.mjs';
import { listWeeks, readWeek } from '../../lib/history.mjs';
import { config, parseFlags, runMain, todayFrom } from '../../lib/tool.mjs';
import { weekOf } from '../../lib/weeks.mjs';
import { briefsDir, commitToNewBranch, factSectionsOf, listBriefs, liveUrl, writtenIn } from './briefStore.mjs';

const readStdin = async () => {
  let s = '';
  for await (const chunk of process.stdin) s += chunk;
  return s;
};

function newestIndex(historyDir) {
  for (const w of listWeeks(historyDir).reverse()) {
    const i = readWeek(historyDir, w, 'index');
    if (i) return i;
  }
  return null;
}

async function main() {
  const [sub, ...rest] = process.argv.slice(2);
  const { flags, positional } = parseFlags(rest, { json: 'bool', date: 'string', draft: 'string' });
  const cfg = config();

  if (sub === 'write') {
    if (positional.length) throw new UsageError(`unexpected argument "${positional[0]}"`);
    if (flags.date && !/^\d{4}-\d{2}-\d{2}$/.test(flags.date)) throw new UsageError('--date takes YYYY-MM-DD');
    let b;
    try {
      b = JSON.parse(await readStdin());
    } catch {
      throw new UsageError('brief write: stdin is not JSON');
    }
    const written = flags.date ?? todayFrom();
    const briefs = listBriefs(cfg.projectRoot);
    const slug = slugOf(b.route, b.question);
    if (briefs.some((x) => x.slug === slug)) throw new HarnessError(`there is a brief for ${b.route} already (${DEFAULTS.briefsPath}/${slug}.md)`);
    const errors = checkBrief(b, {
      factSections: factSectionsOf(resolveSite(cfg)),
      product: cfg.product.name,
      writtenThisWeek: writtenIn(briefs, weekOf(written)),
      maxPerWeek: DEFAULTS.maxPagesPerWeek,
    });
    if (errors.length) throw new HarnessError('the brief was not written:', { details: errors });
    const dir = briefsDir(cfg.projectRoot);
    mkdirSync(dir, { recursive: true });
    const path = join(dir, `${slug}.md`);
    writeFileSync(path, formatBrief({ ...b, language: cfg.language }, { product: cfg.product.name, written }));
    console.log(`wrote the brief for ${b.route} (${relative(cfg.projectRoot, path)})`);
    return 0;
  }

  if (sub === 'list') {
    const index = newestIndex(cfg.historyDir);
    const rows = listBriefs(cfg.projectRoot).map((b) => ({ slug: b.slug, question: b.question, questionId: b.questionId, route: b.route, written: b.written, live: liveUrl(b, cfg.siteUrl, index) }));
    if (flags.json) console.log(JSON.stringify(rows, null, 2));
    else console.log(rows.length ? rows.map((r) => `${r.written}  ${r.route}  ${r.live ? 'live' : 'not live yet'}  ${r.question}`).join('\n') : 'no briefs yet');
    return 0;
  }

  if (sub === 'draft-branch') {
    const [slug] = positional;
    if (!slug || !flags.draft) throw new UsageError('usage: discovery-harness brief draft-branch <slug> --draft <file>');
    const briefPath = join(briefsDir(cfg.projectRoot), `${slug}.md`);
    if (!existsSync(briefPath)) throw new HarnessError(`there is no brief ${slug}`);
    if (!existsSync(flags.draft)) throw new HarnessError(`there is no draft at ${flags.draft}`);
    const problems = checkPage(readFileSync(flags.draft, 'utf8'), parseBrief(readFileSync(briefPath, 'utf8')));
    if (problems.length) throw new HarnessError('the draft says more than its brief:', { details: problems });
    const tmp = mkdtempSync(join(tmpdir(), 'dsh-index-'));
    try {
      const branch = `discovery/page-${slug}`;
      const commit = commitToNewBranch(
        cfg.projectRoot,
        branch,
        { [`${DEFAULTS.briefsPath}/${slug}.md`]: briefPath, [`${DEFAULTS.draftsPath}/${slug}.md`]: flags.draft },
        `A draft of the page that answers: ${parseBrief(readFileSync(briefPath, 'utf8')).question}`,
        join(tmp, 'index'),
      );
      console.log(`put the brief and the draft on ${branch} (${commit.slice(0, 7)})`);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
    return 0;
  }

  throw new UsageError('brief takes write, list or draft-branch');
}

runMain('brief', main);
