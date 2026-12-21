#!/usr/bin/env node
/**
 * tune — fixes to the pages already on the site (part 5): titles seen but not clicked,
 * links between pages, stale pages refreshed or retired. The plugin never makes a fix:
 * each leaves as a tuning brief on a branch, for whoever builds the site.
 *
 *   discovery-harness tune [--fetch]
 *       the week's evidence, as JSON, kept as <history>/<week>/tuning.json: every page
 *       of the site (read from the live site, or from its source folder before launch)
 *       with its title, description, links in and out, its numbers in Google over the
 *       last `tuneWeeks` final search weeks, the searches it shows for, its page brief,
 *       when it was last tuned, and its signals ({"kind", "why": [lines]}): `title`,
 *       `links`, `refresh`, `retire`; the comparison pages that need a refresh (part 4
 *       handles those); the app's changes the changelog took in the last
 *       `pageQuietWeeks` weeks (`changes`: a page describing a changed feature may need
 *       an update); the week's ceiling. With --fetch, the sources the briefs of live
 *       pages cite are read again, and a source that no longer holds is a reason to
 *       refresh
 *   discovery-harness tune save [--add] < picks.json
 *       keeps the run's picks for the week: a JSON list of {"route", "kind"}, at most
 *       `maxTuningPerWeek` less the briefs written this week, each with a signal of its
 *       kind in the week's evidence (a `links` pick may rest on the run's own judgment of
 *       which pages answer a reader's next question, an `update` on its reading of the
 *       page against the product record and the app's changes), no page tuned in the
 *       last `tuneRepeatWeeks` weeks (an update aside). With --add, the picks join
 *       those the week holds already
 *   discovery-harness tune write [--date <YYYY-MM-DD>] < tuning.json
 *       writes discovery/tuning/<page>-<date>.md for a pick: {"route", "kind"} and, by
 *       kind, "title", "description", "claims": [{"text", "fact"} | {"text", "page":
 *       "<date read>"}]; "links": [{"from", "text", "to", "why"}]; "redirect": {"to",
 *       "why"}; "brief" (the page brief's slug); "edits": [{"now" | "after" (the page's
 *       words today), "to", "why", and its basis: "fact", "change": {"commit", "date"}
 *       or "source": {"url", "read"}}], the page read again today to find each. Its
 *       "Why" and the searches are the week's evidence, copied; it refuses a brief that
 *       breaks a rule (lib/tuning.mjs), naming each
 *   discovery-harness tune list [--json]
 *       every tuning brief, with whether its change is live (the newest `tune check`)
 *   discovery-harness tune check
 *       reads the site for each tuning brief: the new title served, the links in place,
 *       the redirect answering (301 or 308 to its page), a refresh's branch merged, an
 *       update's new words on the page; kept
 *       as <history>/<week>/tuned.json, so the report can set the weeks before a fix
 *       against the weeks after
 *   discovery-harness tune draft-branch <slug> [--draft <file>]
 *       puts the tuning brief on a new branch, discovery/tune-<slug>, made from HEAD,
 *       without touching the working tree or the branch checked out; a refresh also takes
 *       its page brief, refreshed (`brief write --refresh`) since the tuning brief was
 *       written, and the page's new text (--draft), checked against that brief
 *
 * Exit 0 done · 1 a rule broken, or the branch exists · 2 used wrongly · 3 no settings
 * file.
 *
 * Tested by `tune.test.mjs`.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';

import { checkPage, parseBrief } from '../../lib/brief.mjs';
import { comparisonState, competitorSlug } from '../../lib/competitor.mjs';
import { resolveSite } from '../../lib/config.mjs';
import { DEFAULTS } from '../../lib/defaults.mjs';
import { HarnessError, UsageError } from '../../lib/errors.mjs';
import { listWeeks, readWeek, writeWeek } from '../../lib/history.mjs';
import { request } from '../../lib/net.mjs';
import { parseQuestions } from '../../lib/questions.mjs';
import { livePages, readHtml, sourcePages, textOf } from '../../lib/sitePages.mjs';
import { sourceProblems } from '../../lib/sources.mjs';
import { config, parseFlags, runMain, todayFrom } from '../../lib/tool.mjs';
import { checkTuning, formatTuning, squash, tuningHeading, tuningSlug } from '../../lib/tuning.mjs';
import { lastFinalSearchWeek, weekOf } from '../../lib/weeks.mjs';
import { briefsDir, commitToNewBranch, factSectionsOf, listBriefs } from '../brief/briefStore.mjs';
import { newestCheck, recordsBySlug } from '../competitors/competitorsStore.mjs';
import { commitsNamed, listEntries } from '../changes/changesStore.mjs';
import { checkPicks, linkSignals, pageEvidence, pageNumbers, pageSearches, periodOf, quietLine, splitSignals, staleLines, titleSignals, urlOf } from './tuneLib.mjs';
import { listTunings, newestTuned, refreshMerged, tuneBranch, tuningDir } from './tuneStore.mjs';

const readStdin = async () => {
  let s = '';
  for await (const chunk of process.stdin) s += chunk;
  return s;
};
const norm = (u) => (u || '').replace(/\/+$/, '') || '/';
const daysSince = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

/** A page's words today: served, where the site has a public address, else from its source file; null where it cannot be read. */
async function pageText(cfg, route) {
  if (cfg.siteUrl) {
    const html = await fetchPage(urlOf(cfg.siteUrl, route));
    return html ? textOf(html) : null;
  }
  const site = resolveSite(cfg);
  if (!site.root) return null;
  const page = sourcePages(site.root, DEFAULTS.indexMaxPages).find((p) => p.route === route);
  return page ? textOf(readFileSync(join(site.root, page.file), 'utf8')) : null;
}
const readJson = async (what) => {
  try {
    return JSON.parse(await readStdin());
  } catch {
    throw new UsageError(`tune ${what}: stdin is not JSON`);
  }
};

/** The last `n` final search weeks the history holds, oldest first: [[week, search.json]]. */
function searchWeeks(h, upTo, n) {
  return listWeeks(h)
    .filter((w) => w <= upTo)
    .map((w) => [w, readWeek(h, w, 'search')])
    .filter(([, s]) => s?.final)
    .slice(-n);
}

async function evidence(cfg, { today, fetch }) {
  const h = cfg.historyDir;
  const week = weekOf(today);
  const site = resolveSite(cfg);
  const lastFinal = lastFinalSearchWeek(today, DEFAULTS.searchLagDays);
  const pages = cfg.siteUrl ? await livePages(cfg.siteUrl, DEFAULTS.indexMaxPages) : site.root ? sourcePages(site.root, DEFAULTS.indexMaxPages) : [];
  const briefs = listBriefs(cfg.projectRoot);
  const tunings = listTunings(cfg.projectRoot);
  const recent = searchWeeks(h, lastFinal, DEFAULTS.tuneWeeks);
  const quietSpan = searchWeeks(h, lastFinal, DEFAULTS.pageQuietWeeks);
  const indexTakes = listWeeks(h).map((w) => [w, readWeek(h, w, 'index')]).filter(([, i]) => i);
  const ai = readWeek(h, week, 'ai');
  const set = existsSync(cfg.questionsPath) ? parseQuestions(readFileSync(cfg.questionsPath, 'utf8')) : { retired: [] };
  const factSections = factSectionsOf(site);

  const numbers = new Map();
  const searches = new Map();
  const quiet = new Map();
  const stale = new Map();
  for (const p of pages) {
    if (!p.url) continue;
    numbers.set(p.route, pageNumbers(recent.map(([, s]) => s), p.url));
    searches.set(p.route, pageSearches(recent.map(([, s]) => s), p.url));
    const brief = briefs.find((b) => b.route === p.route);
    const liveSince = indexTakes.find(([, i]) => i.pages.some((x) => norm(x.url) === norm(p.url)))?.[0] ?? null;
    const answers = brief?.questionId && ai ? ai.results.filter((r) => r.question === brief.questionId && !r.error).map((r) => ({ mentioned: r.mentioned, citesPage: (r.citedUrls || []).some((u) => norm(u) === norm(p.url)) })) : null;
    const q = quietLine({ liveSince, week, searchWeeks: quietSpan.map(([w]) => w), impressions: pageNumbers(quietSpan.map(([, s]) => s), p.url).impressions, answers });
    if (q) quiet.set(p.route, q);
  }
  for (const b of briefs) {
    const live = pages.find((p) => p.route === b.route);
    if (!live) continue;
    const problems = fetch && cfg.siteUrl ? await sourceProblems(b.claims) : [];
    const lines = staleLines(b, { factSections, retired: set.retired, sourceProblems: problems, today, reviewMaxDays: DEFAULTS.pageReviewMaxDays });
    if (lines.length) stale.set(b.route, lines);
  }
  const records = recordsBySlug(cfg.projectRoot);
  const check = newestCheck(h, week);
  const out = {
    week,
    takenAt: today,
    pagesFrom: cfg.siteUrl ? 'the live site' : site.root ? 'the source folder' : 'nowhere: no public address and no site folder',
    searchWeeks: recent.length ? `${recent[0][0]} to ${recent.at(-1)[0]}` : null,
    cap: { max: DEFAULTS.maxTuningPerWeek, writtenThisWeek: tunings.filter((t) => t.written && weekOf(t.written) === week).length, repeatWeeks: DEFAULTS.tuneRepeatWeeks, note: 'The most fixes a week takes, never a target: pick none where no page needs one.' },
    changes: listEntries(cfg.projectRoot)
      .filter((e) => e.written && daysSince(e.written, today) < DEFAULTS.pageQuietWeeks * 7)
      .map((e) => ({ release: e.release, written: e.written, changes: e.changes.map((c) => ({ text: c.text, commits: c.commits.map((k) => k.commit), ...(c.fact ? { fact: c.fact } : {}) })) })),
    pages: pageEvidence({
      pages,
      numbers,
      searches,
      briefs,
      stale,
      quiet,
      titles: titleSignals(numbers, { period: periodOf(recent.map(([w]) => w)) }),
      links: linkSignals(pages, briefs),
      splits: splitSignals(searchWeeks(h, lastFinal, DEFAULTS.splitWeeks), (u) => pages.find((p) => p.url && norm(p.url) === norm(u))?.route ?? null),
      tunings,
      today,
    }),
    comparisons: briefs
      .filter((b) => b.compare)
      .map((b) => ({ route: b.route, competitor: b.compare.competitor, ...comparisonState(b.compare, records.get(competitorSlug(b.compare.competitor)), { checked: check?.lines ?? [], today, maxDays: DEFAULTS.competitorLineMaxDays }) }))
      .filter((c) => c.stale),
  };
  return out;
}

async function fetchPage(url) {
  try {
    const res = await request({ url });
    return res.status === 200 ? res.text : null;
  } catch (err) {
    if (err instanceof HarnessError) return null;
    throw err;
  }
}

/** Whether a tuning brief's change is on the site: { live, detail }. */
async function liveState(cfg, t) {
  if (t.kind === 'refresh') return refreshMerged(cfg.projectRoot, t) ? { live: true, detail: 'its branch is merged' } : { live: false, detail: 'its branch is not merged yet' };
  if (!cfg.siteUrl) return { live: false, detail: 'the site has no public address yet' };
  const ws = (s) => (s || '').replace(/\s+/g, ' ').trim();
  if (t.kind === 'title') {
    const html = await fetchPage(urlOf(cfg.siteUrl, t.route));
    if (!html) return { live: false, detail: 'the page does not answer' };
    const served = readHtml(html, cfg.siteUrl);
    return ws(served.title) === ws(t.title) ? { live: true, detail: 'the new title is served' } : { live: false, detail: `the page's title is still "${served.title ?? 'none'}"` };
  }
  if (t.kind === 'update') {
    const text = await pageText(cfg, t.route);
    if (text === null) return { live: false, detail: 'the page does not answer' };
    const n = t.edits.filter((e) => squash(text).includes(squash(e.to))).length;
    return n === t.edits.length ? { live: true, detail: `all ${n} edits are on the page` } : { live: false, detail: `${n} of ${t.edits.length} edits are on the page` };
  }
  if (t.kind === 'links') {
    let n = 0;
    for (const k of t.links) {
      const html = await fetchPage(urlOf(cfg.siteUrl, k.from));
      if (html && readHtml(html, cfg.siteUrl).links.includes(k.to)) n++;
    }
    return n === t.links.length ? { live: true, detail: `all ${n} links are in place` } : { live: false, detail: `${n} of ${t.links.length} links are in place` };
  }
  let res;
  try {
    res = await request({ url: urlOf(cfg.siteUrl, t.route), follow: false });
  } catch (err) {
    if (err instanceof HarnessError) return { live: false, detail: err.message };
    throw err;
  }
  const to = res.location ? norm(new URL(res.location, cfg.siteUrl).pathname) : null;
  if ([301, 308].includes(res.status) && to === norm(t.redirect.to)) return { live: true, detail: `it redirects to ${t.redirect.to}` };
  if ([302, 307].includes(res.status)) return { live: false, detail: `it redirects to ${to}, but not permanently (${res.status})` };
  return { live: false, detail: `it answers ${res.status}${to ? ` to ${to}` : ''}` };
}

async function main() {
  const [sub, ...rest] = process.argv.slice(2);
  const args = sub && !sub.startsWith('--') ? rest : process.argv.slice(2);
  const { flags, positional } = parseFlags(args, { json: 'bool', date: 'string', draft: 'string', fetch: 'bool', add: 'bool' });
  const cfg = config();
  const today = flags.date ?? todayFrom();
  if (flags.date && !/^\d{4}-\d{2}-\d{2}$/.test(flags.date)) throw new UsageError('--date takes YYYY-MM-DD');
  const week = weekOf(today);
  const h = cfg.historyDir;

  if (!sub || sub.startsWith('--')) {
    if (positional.length) throw new UsageError(`unexpected argument "${positional[0]}"`);
    const ev = await evidence(cfg, { today, fetch: !!flags.fetch });
    const kept = readWeek(h, week, 'tuning');
    writeWeek(h, week, 'tuning', { ...ev, picks: kept?.picks ?? [] });
    console.log(JSON.stringify(ev, null, 2));
    return 0;
  }

  if (sub === 'save') {
    const picks = await readJson('save');
    const ev = readWeek(h, week, 'tuning');
    if (!ev) throw new HarnessError('there is no evidence for this week yet: `discovery-harness tune` reads it first');
    const tunings = listTunings(cfg.projectRoot);
    const before = flags.add ? (ev.picks || []).filter((k) => !tunings.some((t) => t.route === k.route && t.kind === k.kind && t.written && weekOf(t.written) === week)) : [];
    const errors = checkPicks([...before, ...(Array.isArray(picks) ? picks : [])], ev.pages, { writtenThisWeek: tunings.filter((t) => t.written && weekOf(t.written) === week).length });
    if (!Array.isArray(picks)) errors.unshift('the picks are a JSON list of {"route", "kind"}');
    if (errors.length) throw new HarnessError('the picks were not saved:', { details: errors });
    const kept = picks.map((p) => {
      const page = ev.pages.find((e) => e.route === p.route);
      const signal = page.signals.find((s) => s.kind === p.kind);
      return { route: p.route, kind: p.kind, why: signal?.why ?? [], searches: p.kind === 'title' ? page.searches : [], now: { title: page.title, description: page.description } };
    });
    writeWeek(h, week, 'tuning', { ...ev, picks: [...(flags.add ? ev.picks || [] : []), ...kept] });
    console.log(`saved ${kept.length} tuning pick(s) for ${week}${flags.add && ev.picks?.length ? `, beside ${ev.picks.length} kept already` : ''}`);
    return 0;
  }

  if (sub === 'write') {
    if (positional.length) throw new UsageError(`unexpected argument "${positional[0]}"`);
    const t = await readJson('write');
    const ev = readWeek(h, week, 'tuning');
    const pick = ev?.picks?.find((p) => p.route === t.route && p.kind === t.kind) ?? null;
    const tunings = listTunings(cfg.projectRoot);
    const pages = new Map((ev?.pages || []).map((p) => [p.route, p]));
    const briefs = new Map(listBriefs(cfg.projectRoot).map((b) => [b.slug, b]));
    const updating = t.kind === 'update' && Array.isArray(t.edits);
    const errors = checkTuning(t, {
      ...(updating
        ? {
            pageText: await pageText(cfg, t.route),
            commits: t.edits.some((e) => e.change) ? commitsNamed(cfg, t.edits.map((e) => e.change?.commit).filter(Boolean)) : null,
          }
        : {}),
      factSections: factSectionsOf(resolveSite(cfg)),
      product: cfg.product.name,
      pick,
      page: pages.get(t.route),
      pages,
      briefs,
      tunings,
      retiring: new Set(tunings.filter((x) => x.kind === 'retire').map((x) => x.route)),
      today,
    });
    if (pick && t.kind === 'links' && !pick.why.length) {
      // A links pick the evidence gave no signal: its why is the run's own, given per link.
      pick.why = ["The week's evidence gave this page no link signal: these links rest on the run's judgment that the pages answer one reader's next question, as each link's why says."];
    }
    if (pick && t.kind === 'update' && !pick.why.length) {
      pick.why = ['The page was read against the product record and the app\'s changes: each edit says what no longer holds or what the page lacks, and why.'];
    }
    if (errors.length) throw new HarnessError('the tuning brief was not written:', { details: errors });
    const dir = tuningDir(cfg.projectRoot);
    mkdirSync(dir, { recursive: true });
    const slug = tuningSlug(t.route, today, t.kind);
    const path = join(dir, `${slug}.md`);
    if (existsSync(path)) throw new HarnessError(`there is a tuning brief ${slug} already`);
    writeFileSync(path, formatTuning(t, { product: cfg.product.name, written: today, language: cfg.language, pick }));
    console.log(`wrote the tuning brief for ${t.route} (${relative(cfg.projectRoot, path)})`);
    return 0;
  }

  if (sub === 'list') {
    const checked = newestTuned(h, week);
    const rows = listTunings(cfg.projectRoot).map((t) => {
      const c = checked?.tunings.find((x) => x.slug === t.slug);
      return { slug: t.slug, route: t.route, kind: t.kind, written: t.written, live: c ? c.live : null, detail: c?.detail ?? 'not checked yet' };
    });
    if (flags.json) console.log(JSON.stringify(rows, null, 2));
    else console.log(rows.length ? rows.map((r) => `${r.written}  ${r.route}  ${r.kind}  ${r.live ? 'live' : r.live === false ? 'not live yet' : 'not checked yet'}`).join('\n') : 'no tuning briefs yet');
    return 0;
  }

  if (sub === 'check') {
    const tunings = listTunings(cfg.projectRoot);
    if (!tunings.length) {
      console.log('no tuning briefs to check');
      return 0;
    }
    const out = [];
    for (const t of tunings) out.push({ slug: t.slug, route: t.route, kind: t.kind, ...(await liveState(cfg, t)) });
    writeWeek(h, week, 'tuned', { week, checkedAt: today, tunings: out });
    console.log(out.map((t) => `${t.route} (${t.kind}): ${t.live ? 'live' : 'not live'}, ${t.detail}`).join('\n'));
    return 0;
  }

  if (sub === 'draft-branch') {
    const [slug] = positional;
    if (!slug) throw new UsageError('usage: discovery-harness tune draft-branch <slug> [--draft <file>]');
    const t = listTunings(cfg.projectRoot).find((x) => x.slug === slug);
    if (!t) throw new HarnessError(`there is no tuning brief ${slug}`);
    const files = { [`${DEFAULTS.tuningPath}/${slug}.md`]: t.path };
    if (t.kind === 'refresh') {
      if (!flags.draft) throw new UsageError('a refresh takes --draft <file>: the page\'s text, drafted again from its refreshed brief');
      if (!existsSync(flags.draft)) throw new HarnessError(`there is no draft at ${flags.draft}`);
      const briefPath = join(briefsDir(cfg.projectRoot), `${t.brief}.md`);
      if (!existsSync(briefPath)) throw new HarnessError(`there is no page brief ${t.brief}`);
      const brief = parseBrief(readFileSync(briefPath, 'utf8'));
      if (!brief.refreshed || brief.refreshed < t.written) throw new HarnessError(`the page brief ${t.brief} was not refreshed since ${t.written}: \`brief write --refresh\` writes it again first`);
      const problems = checkPage(readFileSync(flags.draft, 'utf8'), brief);
      if (problems.length) throw new HarnessError('the draft says more than its brief:', { details: problems });
      files[`${DEFAULTS.briefsPath}/${t.brief}.md`] = briefPath;
      files[`${DEFAULTS.draftsPath}/${t.brief}.md`] = flags.draft;
    } else if (flags.draft) throw new UsageError('--draft is for a refresh only');
    const tmp = mkdtempSync(join(tmpdir(), 'dsh-index-'));
    try {
      const branch = tuneBranch(slug);
      const commit = commitToNewBranch(cfg.projectRoot, branch, files, `Tune ${t.route}: ${tuningHeading(t.kind)}`, join(tmp, 'index'));
      console.log(`put the tuning brief${t.kind === 'refresh' ? ', the refreshed brief and the draft' : ''} on ${branch} (${commit.slice(0, 7)})`);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
    return 0;
  }

  throw new UsageError('tune takes nothing, save, write, list, check or draft-branch');
}

runMain('tune', main);
