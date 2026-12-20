#!/usr/bin/env node
/**
 * brief — the page briefs (lib/brief.mjs says their form and their rules).
 *
 *   discovery-harness brief write [--date <YYYY-MM-DD>] < brief.json
 *       writes discovery/briefs/<slug>.md from a JSON object: {"question", "questionId",
 *       "alsoAnswers": [question ids], "buyer", "route", "searches": [{"query",
 *       "impressions", "page", "position"}], "ranksNow": [{"url", "read", "lacks"}],
 *       "claims": [{"text", "fact"} | {"text", "source": {"url", "read"}}], "adds":
 *       [claims], "unique": [{"text", "fact"}], "considered": [{"route", "why"}],
 *       "mustNot": [{"text", "fact"}], "links": {"to": [], "from": []}, "title",
 *       "description", "compare", "authorNote"}; refuses a brief that breaks a rule (lib/brief.mjs),
 *       naming each: too little substance (`briefMinClaims`, `briefMinSourced`, what
 *       answers it now and what the page adds), a route not directly in the articles
 *       folder (`articlesRoute`), a page the site has already, no word on why no page
 *       the site has can hold it, a page added before that moved nothing, or the
 *       ceiling of `maxNewPages` over `newPagesWeeks` weeks reached. A comparison
 *       page's brief adds "compare" (lib/comparison.mjs says its form): its rows rest on
 *       the product record and on the competitor's record, `maxComparisons` of them in
 *       the window. Every brief names its author (the `author` setting, a real person the
 *       owner gave, never made up) and hands the byline, the dates („Published", „Last
 *       reviewed": the day the page or its refresh goes live, merging being the author's
 *       review) and the Article and Person tags to whoever builds the site; it refuses a
 *       brief while nobody is named. "authorNote" is the author's own few sentences
 *       („From the author", at most `authorNoteMaxChars`), kept as they gave them: the
 *       draft carries it word for word. With --refresh, replaces the brief at that route, keeping the date
 *       it was first written: a refresh is no new page, so neither the ceiling nor the
 *       rules for a new page's place count it (part 4 refreshes a comparison whose
 *       lines changed, part 5 a page whose facts or sources did); the substance rules
 *       hold. An article about an app change (part 6) adds "change": {"release",
 *       "claims": [{"text", "change": {"commit", "date"}}], "screenshots": [{"name",
 *       "shows", "path", "commit", "steps"}]}: it answers a question of the set, each
 *       claim rests on a commit of the app, it shows at least one screenshot, and the
 *       window takes `maxArticles` of them; `changes draft-branch` puts it on a branch.
 *       A research piece (part 7) adds "research": {"protocol", "attempt", "sampleLine",
 *       "screenshots": [names], "claims": [{"text", "run": {"step"}}]}: every claim rests
 *       on a step of that attempt of an approved protocol, a number in it is in what the
 *       step recorded, and what its kind owes the reader is there (lib/research.mjs,
 *       researchProblems); `research draft-branch` puts it on a branch
 *   discovery-harness brief list [--json]
 *       every brief, with its question, route, date and whether its page is live (the
 *       newest index status lists its address); a comparison's also whether it needs a
 *       refresh (a line it rests on changed, is gone, was read again or is older than
 *       `competitorLineMaxDays`), and why
 *   discovery-harness brief draft-branch <slug> --draft <file>
 *       puts the brief and the draft of the page's text
 *       (discovery/drafts/<slug>.md) on a new branch, discovery/page-<slug>, made from
 *       HEAD, without touching the working tree or the branch checked out; refuses a
 *       draft that `brief-check --page` would fail. With --refresh, the branch is
 *       discovery/refresh-<slug>-<date>, for a page already built
 *
 * Exit 0 done · 1 a rule broken, or the branch exists · 2 used wrongly · 3 no settings
 * file.
 *
 * Tested by `brief.test.mjs`.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';

import { checkBrief, checkPage, formatBrief, parseBrief, slugOf } from '../../lib/brief.mjs';
import { newsSourceProblems, parseWatch } from '../../lib/watch.mjs';
import { resolveSite } from '../../lib/config.mjs';
import { DEFAULTS } from '../../lib/defaults.mjs';
import { HarnessError, UsageError } from '../../lib/errors.mjs';
import { listWeeks, readWeek } from '../../lib/history.mjs';
import { parseQuestions } from '../../lib/questions.mjs';
import { config, parseFlags, runMain, todayFrom } from '../../lib/tool.mjs';
import { weekOf } from '../../lib/weeks.mjs';
import { checkComparison } from '../../lib/comparison.mjs';
import { comparisonState, competitorSlug } from '../../lib/competitor.mjs';
import { newestCheck, recordsBySlug } from '../competitors/competitorsStore.mjs';
import { commitsNamed } from '../changes/changesStore.mjs';
import { researchProblems } from '../../lib/research.mjs';
import { listProtocols } from '../research/researchStore.mjs';
import { listAttempts, stepTexts } from '../research/researchRun.mjs';
import { briefsDir, commitToNewBranch, comparisonContext, factSectionsOf, heldPages, knownPages, listBriefs, liveUrl, writtenInWindow } from './briefStore.mjs';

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
  const { flags, positional } = parseFlags(rest, { json: 'bool', date: 'string', draft: 'string', refresh: 'bool' });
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
    const today = flags.date ?? todayFrom();
    const briefs = listBriefs(cfg.projectRoot);
    const slug = slugOf(b.route, b.question);
    const existing = briefs.find((x) => x.slug === slug);
    if (existing && !flags.refresh) throw new HarnessError(`there is a brief for ${b.route} already (${DEFAULTS.briefsPath}/${slug}.md)`);
    if (flags.refresh && !existing) throw new HarnessError(`--refresh replaces a brief, and ${b.route} has none`);
    if (flags.refresh && existing.compare && !b.compare) throw new HarnessError('a refreshed comparison brief keeps its comparison');
    const week = weekOf(today);
    const factSections = factSectionsOf(resolveSite(cfg));
    const newPage = !flags.refresh;
    const set = existsSync(cfg.questionsPath) ? parseQuestions(readFileSync(cfg.questionsPath, 'utf8')) : null;
    const protocol = b.research ? listProtocols(cfg.projectRoot).find((x) => x.slug === b.research.protocol) ?? null : null;
    const attempt = protocol ? listAttempts(cfg.stateDir, protocol.slug).find((a) => a.attempt === Number(b.research.attempt)) ?? null : null;
    if (flags.refresh && b.authorNote === undefined && existing.authorNote) b.authorNote = existing.authorNote;
    const errors = checkBrief(b, {
      author: cfg.author ?? null,
      maxNoteChars: DEFAULTS.authorNoteMaxChars,
      runSteps: attempt ? stepTexts(attempt) : null,
      factSections,
      product: cfg.product.name,
      newPage,
      articlesRoute: cfg.articlesRoute ?? null,
      sitePages: knownPages(cfg.historyDir, week),
      held: newPage ? heldPages(cfg, briefs, today) : [],
      pagesInWindow: newPage ? writtenInWindow(briefs, today) : 0,
      maxNewPages: DEFAULTS.maxNewPages,
      windowWeeks: DEFAULTS.newPagesWeeks,
      minClaims: DEFAULTS.briefMinClaims,
      minSourced: DEFAULTS.briefMinSourced,
      questionIds: set ? set.questions.map((q) => q.id) : null,
      ...(b.change
        ? {
            commits: commitsNamed(cfg, [...(b.change.claims || []).map((c) => c.change?.commit), ...(b.change.screenshots || []).map((x) => x.commit)].filter(Boolean)),
            articlesInWindow: newPage ? writtenInWindow(briefs, today, (x) => !!x.change) : 0,
            maxArticles: DEFAULTS.maxArticles,
            maxScreenshots: DEFAULTS.maxScreenshots,
          }
        : {}),
    });
    if (b.research) {
      const { text, path: _, ...fields } = protocol ?? {};
      errors.push(...researchProblems(b, { protocol: protocol ? fields : null, attempt, runSteps: attempt ? stepTexts(attempt) : null }));
    }
    const watchFile = resolve(cfg.projectRoot, DEFAULTS.watchPath);
    if (existsSync(watchFile)) errors.push(...newsSourceProblems([...(b.claims || []), ...(b.adds || []), ...(b.unique || [])], parseWatch(readFileSync(watchFile, 'utf8'))));
    errors.push(...checkComparison(b.compare, comparisonContext(cfg, { factSections, today, comparisonsInWindow: newPage ? writtenInWindow(briefs, today, (x) => !!x.compare) : 0 })));
    if (errors.length) throw new HarnessError('the brief was not written:', { details: errors });
    const dir = briefsDir(cfg.projectRoot);
    mkdirSync(dir, { recursive: true });
    const path = join(dir, `${slug}.md`);
    const dates = existing ? { written: existing.written, refreshed: today } : { written: today };
    writeFileSync(path, formatBrief({ ...b, language: cfg.language }, { product: cfg.product.name, author: cfg.author, ...dates }));
    console.log(`${existing ? 'refreshed' : 'wrote'} the brief for ${b.route} (${relative(cfg.projectRoot, path)})`);
    return 0;
  }

  if (sub === 'list') {
    const index = newestIndex(cfg.historyDir);
    const today = todayFrom();
    const records = recordsBySlug(cfg.projectRoot);
    const check = newestCheck(cfg.historyDir, weekOf(today));
    const rows = listBriefs(cfg.projectRoot).map((b) => ({
      slug: b.slug,
      question: b.question,
      questionId: b.questionId,
      route: b.route,
      written: b.written,
      ...(b.refreshed ? { refreshed: b.refreshed } : {}),
      live: liveUrl(b, cfg.siteUrl, index),
      ...(b.compare ? { comparison: { competitor: b.compare.competitor, kind: b.compare.kind, ...comparisonState(b.compare, records.get(competitorSlug(b.compare.competitor)), { checked: check?.lines ?? [], today, maxDays: DEFAULTS.competitorLineMaxDays }) } } : {}),
    }));
    if (flags.json) console.log(JSON.stringify(rows, null, 2));
    else console.log(rows.length ? rows.map((r) => `${r.written}  ${r.route}  ${r.live ? 'live' : 'not live yet'}${r.comparison?.stale ? '  needs a refresh' : ''}  ${r.question}`).join('\n') : 'no briefs yet');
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
      const branch = flags.refresh ? `discovery/refresh-${slug}-${todayFrom()}` : `discovery/page-${slug}`;
      const commit = commitToNewBranch(
        cfg.projectRoot,
        branch,
        { [`${DEFAULTS.briefsPath}/${slug}.md`]: briefPath, [`${DEFAULTS.draftsPath}/${slug}.md`]: flags.draft },
        `${flags.refresh ? 'A refreshed draft of the page' : 'A draft of the page'} that answers: ${parseBrief(readFileSync(briefPath, 'utf8')).question}`,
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
