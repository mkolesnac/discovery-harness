#!/usr/bin/env node
/**
 * report — writes the week's report from the history: Google searches and clicks,
 * pages not in Google and why, and how often the AI assistants name the product, each
 * against last week and the baseline.
 *
 *   discovery-harness report [--json]
 *
 * Writes <history>/<this ISO week>/report.md and prints its path and its headline
 * lines; with --json, the headline as JSON ({ week, shown, clicks, named, needsYou,
 * path }). The first report of a week that has an AI check sets the baseline, which is
 * never moved afterwards. The searches it shows are those of the newest week whose
 * data Google has given (`search-data` fetches them); the site's changes are its
 * commits since the start of last week, under the site's folder (`siteRoot` in the
 * settings; left out where there is none). The competitors' part reads their records,
 * the newest `competitors check` and the comparison briefs. The app's changes are this
 * week's `changes` evidence, the changelog entries and the articles about a change.
 * The news of the field is this week's `watch check`, with the run's verdicts.
 *
 * Exit 0 written · 2 used wrongly · 3 no settings file.
 *
 * Tested by `report.test.mjs`.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, relative } from 'node:path';

import { resolveSite } from '../../lib/config.mjs';
import { DEFAULTS } from '../../lib/defaults.mjs';
import { HarnessError, UsageError } from '../../lib/errors.mjs';
import { listWeeks, readBaseline, readWeek, setBaselineOnce, weekDir } from '../../lib/history.mjs';
import { parseQuestions } from '../../lib/questions.mjs';
import { config, parseFlags, runMain, todayFrom } from '../../lib/tool.mjs';
import { lastFinalSearchWeek, shiftWeek, weekOf, weekRange, weeksBetween } from '../../lib/weeks.mjs';
import { readAnswers } from '../ai-check/answers.mjs';
import { listBriefs, liveUrl } from '../brief/briefStore.mjs';
import { placeKey } from '../../lib/mention.mjs';
import { listMentions } from '../mention/mentionStore.mjs';
import { listPosts } from '../posts/postsStore.mjs';
import { comparisonState, competitorSlug, daysBetween } from '../../lib/competitor.mjs';
import { scoringContext } from '../ai-check/aiCheckLib.mjs';
import { namedNotWatched } from '../competitors/competitorsLib.mjs';
import { urgentItems } from '../watch/watchLib.mjs';
import { newestCheck, recordsBySlug } from '../competitors/competitorsStore.mjs';
import { buildReport, competitorRows, headline, mentionRows, postRows } from './reportLib.mjs';
import { beforeAfter, urlOf } from '../tune/tuneLib.mjs';
import { listTunings, liveWeeks, newestTuned } from '../tune/tuneStore.mjs';
import { listEntries } from '../changes/changesStore.mjs';

/** The newest week before or at `upTo` that holds `kind`, or null. */
function newest(historyDir, weeks, kind, upTo) {
  for (const w of [...weeks].reverse()) if (w <= upTo && readWeek(historyDir, w, kind)) return w;
  return null;
}

function siteChanges(cfg, since) {
  try {
    const site = resolveSite(cfg);
    if (!site.root) return undefined;
    const out = execFileSync('git', ['log', `--since=${since}T00:00:00`, '--date=short', '--format=%ad%x09%s', '--', relative(cfg.projectRoot, site.root) || '.'], {
      cwd: cfg.projectRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return out
      .split('\n')
      .filter(Boolean)
      .map((l) => {
        const [date, ...rest] = l.split('\t');
        return { date, subject: rest.join('\t') };
      });
  } catch (err) {
    if (err instanceof HarnessError || err.status !== undefined) return null;
    throw err;
  }
}

async function main() {
  const { flags, positional } = parseFlags(process.argv.slice(2), { json: 'bool' });
  if (positional.length) throw new UsageError(`unexpected argument "${positional[0]}"`);
  const cfg = config();
  const h = cfg.historyDir;
  const today = todayFrom();
  const week = weekOf(today);
  const weeks = listWeeks(h);

  const searchWeek = newest(h, weeks, 'search', lastFinalSearchWeek(today, DEFAULTS.searchLagDays));
  const ai = readWeek(h, week, 'ai');
  let baseline = readBaseline(h);
  if (!baseline && ai) baseline = setBaselineOnce(h, { week, searchWeek, takenAt: today });
  const prevAiWeek = newest(h, weeks, 'ai', shiftWeek(week, -1));
  const prevIndexWeek = newest(h, weeks, 'index', shiftWeek(week, -1));
  const aiWeeks = new Set(weeks.filter((w) => readWeek(h, w, 'ai')));
  const missedAiWeeks = baseline && baseline.week < week ? weeksBetween(shiftWeek(baseline.week, 1), shiftWeek(week, -1)).filter((w) => !aiWeeks.has(w)) : [];
  const changesSince = weekRange(shiftWeek(week, -1)).start;

  // Each brief's page: when it went live (the first index take that lists it), and how it is found now.
  const indexWeeks = weeks.map((w) => [w, readWeek(h, w, 'index')]).filter(([, i]) => i);
  const latestIndex = indexWeeks.at(-1)?.[1] ?? null;
  const search = searchWeek ? readWeek(h, searchWeek, 'search') : null;
  const pagesAdded = listBriefs(cfg.projectRoot).map((b) => {
    const url = liveUrl(b, cfg.siteUrl, latestIndex);
    if (!url) return { route: b.route, url: null };
    const firstWeek = indexWeeks.find(([, i]) => liveUrl(b, cfg.siteUrl, i))?.[0] ?? week;
    const page = latestIndex.pages.find((p) => p.url === url);
    const rows = (search?.queries || []).filter((q) => b.searches.some((s) => s.query === q.query));
    const answers = (ai?.results || []).filter((r) => r.question === b.questionId && !r.error);
    const weeksLive = weeksBetween(firstWeek, week).length - 1;
    const shown = rows.reduce((s, r) => s + r.impressions, 0);
    const named = answers.filter((r) => r.mentioned).length;
    const citesPage = answers.filter((r) => (r.citedUrls || []).some((u) => u.replace(/\/+$/, '') === url.replace(/\/+$/, ''))).length;
    return {
      route: b.route,
      url,
      liveSince: firstWeek,
      indexed: page?.plain ?? null,
      shown,
      clicks: rows.reduce((s, r) => s + r.clicks, 0),
      named,
      of: answers.length,
      citesPage,
      quiet: weeksLive >= DEFAULTS.pageQuietWeeks && shown === 0 && named === 0 && citesPage === 0,
    };
  });

  const mentions = listMentions(cfg.stateDir);
  const records = recordsBySlug(cfg.projectRoot);
  const check = newestCheck(h, week);
  const sc = scoringContext(cfg);
  const competitors = cfg.competitors.length
    ? competitorRows({
        competitors: cfg.competitors,
        ai,
        prevAi: prevAiWeek ? readWeek(h, prevAiWeek, 'ai') : null,
        baseAi: baseline && baseline.week !== week ? readWeek(h, baseline.week, 'ai') : null,
        records,
        check,
        comparisons: listBriefs(cfg.projectRoot)
          .filter((b) => b.compare)
          .map((b) => ({ route: b.route, competitor: b.compare.competitor, live: !!liveUrl(b, cfg.siteUrl, latestIndex), ...comparisonState(b.compare, records.get(competitorSlug(b.compare.competitor)), { checked: check?.lines ?? [], today, maxDays: DEFAULTS.competitorLineMaxDays }) })),
        named: ai ? namedNotWatched(readAnswers(h, week), { names: sc.names, competitors: sc.competitors, ownDomains: sc.domains, inflect: sc.inflect }) : [],
        today,
        maxDays: DEFAULTS.competitorLineMaxDays,
        slugOf: competitorSlug,
        daysBetween,
      })
    : null;
  // Part 5: each tuning brief, whether its change is live, and its page's numbers before and after.
  const tuned = newestTuned(h, week);
  const firstLive = liveWeeks(h);
  const lastFinal = lastFinalSearchWeek(today, DEFAULTS.searchLagDays);
  const byWeek = new Map(weeks.map((w) => [w, readWeek(h, w, 'search')]).filter(([, s]) => s?.final));
  const tuningList = listTunings(cfg.projectRoot).map((t) => {
    const c = tuned?.tunings.find((x) => x.slug === t.slug);
    const liveSince = firstLive.get(t.slug) ?? null;
    const route = t.kind === 'retire' ? t.redirect?.to : t.route;
    return {
      slug: t.slug,
      route: t.route,
      kind: t.kind,
      written: t.written,
      redirectTo: t.redirect?.to ?? null,
      live: c ? c.live : null,
      detail: c?.detail ?? null,
      liveSince,
      measured: route,
      ...(liveSince && cfg.siteUrl && route ? beforeAfter(byWeek, urlOf(cfg.siteUrl, route), liveSince, lastFinal) : {}),
      waiting: !c?.live && daysBetween(t.written, today) >= DEFAULTS.tuneWeeks * 7,
    };
  });
  const tuningPicks = readWeek(h, week, 'tuning')?.picks ?? null;
  // Part 6: the app's releases without an entry (this week's `changes`), the entries and the articles.
  const changesWeek = readWeek(h, week, 'changes');
  const entries = listEntries(cfg.projectRoot);
  const written = new Set(entries.map((e) => e.release));
  const articles = listBriefs(cfg.projectRoot).filter((b) => b.change);
  const appChanges = cfg.appRoot
    ? {
        pending: (changesWeek?.releases || []).filter((r) => !written.has(r.name)).map((r) => ({ name: r.name, tag: r.tag, date: r.date, commits: r.commits.length + (r.more || 0), notable: r.commits.filter((c) => !c.internal).length })),
        entries: entries.map((e) => ({ release: e.release, released: e.released, written: e.written, changes: e.changes.length })),
        articles: articles.map((b) => ({ route: b.route, release: b.change.release, written: b.written, live: !!liveUrl(b, cfg.siteUrl, latestIndex) })),
      }
    : null;
  // The watch list: this week's new items with the run's verdicts, the urgent ones first in "What needs you".
  const watchWeek = readWeek(h, week, 'watch');
  const hasWatchList = existsSync(join(cfg.projectRoot, DEFAULTS.watchPath));
  const watchItems = (watchWeek?.items || []).map((i) => ({ ...i, verdict: watchWeek.verdicts?.[i.id] ?? null }));
  const watch = !hasWatchList
    ? { missing: true }
    : {
        regions: cfg.regions,
        items: watchItems,
        urgent: urgentItems({ items: watchItems }, today),
        proposed: watchItems.filter((i) => i.verdict?.verdict === 'question'),
        baseline: (watchWeek?.sources || []).filter((x) => x.baseline).map((x) => x.name),
        failed: (watchWeek?.sources || []).filter((x) => x.status !== 200),
        dropped: watchWeek?.dropped || [],
        texts: watchWeek?.texts || [],
      };
  const { markdown, summary } = buildReport({
    watch,
    appChanges,
    tuning: tuningList.length || tuningPicks?.length ? { picks: tuningPicks ?? [], briefs: tuningList } : null,
    competitors,
    places: readWeek(h, week, 'places')?.places ?? null,
    mentions: mentions.length ? mentionRows(mentions, ai, ai ? readAnswers(h, week) : [], placeKey) : null,
    posts: postRows(listPosts(cfg.stateDir), today),
    candidates: readWeek(h, week, 'candidates')?.candidates ?? null,
    pagesAdded,
    week,
    today,
    product: cfg.product.name,
    questions: existsSync(cfg.questionsPath) ? parseQuestions(readFileSync(cfg.questionsPath, 'utf8')) : null,
    search,
    prevSearch: searchWeek ? readWeek(h, shiftWeek(searchWeek, -1), 'search') : null,
    baseSearch: baseline?.searchWeek && baseline.week !== week ? readWeek(h, baseline.searchWeek, 'search') : null,
    index: readWeek(h, week, 'index'),
    access: readWeek(h, week, 'access'),
    facts: readWeek(h, week, 'facts'),
    prevIndex: prevIndexWeek ? readWeek(h, prevIndexWeek, 'index') : null,
    ai,
    prevAi: prevAiWeek ? readWeek(h, prevAiWeek, 'ai') : null,
    baseAi: baseline && baseline.week !== week ? readWeek(h, baseline.week, 'ai') : null,
    baseline: baseline && baseline.week !== week ? baseline : null,
    siteChanges: siteChanges(cfg, changesSince),
    changesSince,
    searchConnected: cfg.searchConnected,
    siteLive: !!cfg.siteUrl,
    missedAiWeeks,
  });
  mkdirSync(weekDir(h, week), { recursive: true });
  const path = join(weekDir(h, week), 'report.md');
  writeFileSync(path, markdown);
  if (flags.json) console.log(JSON.stringify({ ...summary, path }, null, 2));
  else console.log([`wrote ${path}`, ...headline(summary)].join('\n'));
  return 0;
}

runMain('report', main);
