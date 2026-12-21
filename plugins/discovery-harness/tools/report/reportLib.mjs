/**
 * The pure half of `discovery-harness report`: the week's report, in Markdown, from the
 * history. Every number in it is read from the history; a number the history lacks is
 * shown as missing, with the reason, never estimated.
 */
import { ASSISTANTS, DEFAULTS, SOCIAL_NETWORKS } from '../../lib/defaults.mjs';
import { statusLine as postStatus } from '../../lib/post.mjs';
import { addDays, weekRange } from '../../lib/weeks.mjs';
import { daysUntil } from '../../lib/watch.mjs';
import { isIndexed } from '../index-status/indexStatusLib.mjs';

const nf = new Intl.NumberFormat('en-US');
const num = (n) => (n === null || n === undefined ? '–' : nf.format(Math.round(n)));
const pct = (n) => `${(n * 100).toFixed(1)}%`;
const label = (a) => ASSISTANTS[a]?.label ?? a;
const cell = (s) => String(s).replace(/\|/g, '\\|');
const FIX = { title: 'new title and description', links: 'links', retire: 'retire with a redirect', refresh: 'refresh', update: 'update what it says' };

/**
 * What Google confirmed it changed in its search over the two search weeks the report
 * compares (`googleUpdates`, from its status dashboard), as one line, or null: a fact
 * beside the numbers, never a reason given for them.
 */
export function googleUpdatesLine(search, prevSearch) {
  const seen = new Map();
  for (const u of [...(prevSearch?.googleUpdates || []), ...(search?.googleUpdates || [])]) seen.set(`${u.name} ${u.begin}`, u);
  const ups = [...seen.values()].sort((a, b) => a.begin.localeCompare(b.begin));
  if (!ups.length) return null;
  const when = (u) => (u.end === null ? `since ${shortDate(u.begin)}, still running` : u.end === u.begin ? shortDate(u.begin) : `${shortDate(u.begin)} to ${shortDate(u.end)}`);
  const items = ups.map((u) => `${u.kind === 'ranking' ? `the ${u.name}` : `an issue Google reported ("${u.name}")`} (${when(u)})`);
  const list = items.length === 1 ? items[0] : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
  return `Google confirmed ${ups.length === 1 ? 'a change' : 'changes'} to its search in ${prevSearch ? 'these two weeks' : 'this week'}: ${list}. Part of a rise or fall in the Google numbers above may come from ${ups.length === 1 ? 'it' : 'them'} rather than from the site.`;
}

/** A short date: 2026-12-07 → Dec 7. */
export function shortDate(d) {
  return new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

export function period(week) {
  const { start, end } = weekRange(week);
  return `${shortDate(start)} to ${shortDate(end)}`;
}

/** A change from `before` to `now`: "+12%", "−3", "new", or "" where there is nothing to compare. */
export function change(now, before, { asPercent = true } = {}) {
  if (now === null || now === undefined || before === null || before === undefined) return '';
  if (before === 0) return now === 0 ? 'same' : 'new';
  const d = now - before;
  if (d === 0) return 'same';
  if (!asPercent) return `${d > 0 ? '+' : '−'}${nf.format(Math.abs(d))}`;
  return `${d > 0 ? '+' : '−'}${Math.abs(Math.round((d / before) * 100))}%`;
}

const withChange = (now, before, opts) => {
  const c = change(now, before, opts);
  return c ? `${num(now)} (${c})` : num(now);
};

/** The AI check's counts: answers without error, those naming the product, those citing its site. */
export function aiCounts(ai) {
  if (!ai) return null;
  const ok = ai.results.filter((r) => !r.error);
  return { answers: ok.length, named: ok.filter((r) => r.mentioned).length, cited: ok.filter((r) => r.cited).length };
}

const namedOf = (c) => (c ? `${c.named} of ${c.answers}` : '–');

/** What a route asks of the owner, in plain words. */
const ROUTE_WORDS = {
  update: (r) => `your page ${r.page} says it: a fix to that page is suggested`,
  correction: (r) => `${r.site} says it: a note asking them to correct it is drafted for you to send`,
  memory: () => "no page cited says it, so it is the model's own memory: it changes when the model is trained again, and your pages saying it right is the fix",
  raised: () => 'yours to decide: nothing is drafted',
};

/** The fact check's part of the report: what the assistants get wrong about the product, findings first. */
export function factsSection(facts, product, label) {
  const L = [`### What the assistants get wrong about ${cell(product)}`, ''];
  const wrong = facts.findings || [];
  const firm = wrong.filter((f) => f.finding);
  const single = wrong.filter((f) => !f.finding);
  L.push(`The fact questions were asked in ${facts.week}: ${facts.answers} answers, each claim held to the product record.`, '');
  if (!wrong.length) {
    L.push('Every claim the answers made matches the product record.', '');
    return L;
  }
  if (firm.length) {
    L.push('| What they say | Who | The product record says | Where it comes from |', '| --- | --- | --- | --- |');
    for (const f of firm) {
      const who = [...new Set(f.claims.map((c) => label(c.assistant)))].join(', ') + (f.earlier.length ? `, and in ${f.earlier.join(', ')}` : '');
      const says = f.verdict === 'confused' ? `it is confused with ${f.confusedWith}` : f.record ?? '–';
      L.push(`| ${cell(f.claims[0].claim)} | ${cell(who)} | ${cell(says)} | ${cell(f.routes.map((r) => ROUTE_WORDS[r.route](r)).join('; '))} |`);
    }
    L.push('');
  }
  if (single.length) L.push(`${single.length} other claim${single.length === 1 ? ' is' : 's are'} wrong in one answer only: listed in the history, and acted on once another answer repeats ${single.length === 1 ? 'it' : 'them'}.`, '');
  return L;
}

/** Searches by text, for comparing two weeks. */
const byQuery = (search) => new Map((search?.queries || []).map((q) => [q.query, q]));

/**
 * The searches that moved most in impressions from one week to the next: { rising,
 * falling, fresh }. A move counts when it is at least `minChange` impressions and
 * `minShare` of last week's.
 */
export function movers(cur, prev, n, { minChange = 10, minShare = 0.1 } = {}) {
  if (!cur || !prev) return { rising: [], falling: [], fresh: [] };
  const before = byQuery(prev);
  const now = byQuery(cur);
  const deltas = [...new Set([...before.keys(), ...now.keys()])].map((q) => ({
    query: q,
    now: now.get(q)?.impressions ?? 0,
    before: before.get(q)?.impressions ?? 0,
  }));
  const big = (d) => Math.abs(d.now - d.before) >= Math.max(minChange, d.before * minShare);
  const rising = deltas.filter((d) => d.before > 0 && d.now > d.before && big(d)).sort((a, b) => b.now - b.before - (a.now - a.before)).slice(0, n);
  const falling = deltas.filter((d) => d.now < d.before && big(d)).sort((a, b) => a.now - a.before - (b.now - b.before)).slice(0, n);
  const fresh = deltas.filter((d) => d.before === 0 && d.now > 0).sort((a, b) => b.now - a.now).slice(0, n);
  return { rising, falling, fresh };
}

/** Searches seen often but rarely clicked. */
export function rarelyClicked(search, { minImpressions, maxClickRate }) {
  return (search?.queries || []).filter((q) => q.impressions >= minImpressions && q.ctr <= maxClickRate).sort((a, b) => b.impressions - a.impressions);
}

/** Index changes between two takes: { notIndexed: [{ page, since }], dropped, added }. */
export function indexChanges(cur, prev) {
  if (!cur) return null;
  const before = new Map((prev?.pages || []).map((p) => [p.url, p]));
  const notIndexed = cur.pages.filter((p) => !isIndexed(p)).map((p) => ({ ...p, isNew: !prev || !before.has(p.url) || isIndexed(before.get(p.url)) }));
  const dropped = prev ? cur.pages.filter((p) => !isIndexed(p) && before.has(p.url) && isIndexed(before.get(p.url))) : [];
  const added = prev ? cur.pages.filter((p) => isIndexed(p) && (!before.has(p.url) || !isIndexed(before.get(p.url)))) : [];
  return { notIndexed, dropped, added };
}

/** How often each competitor is named, this week and last. */
export function competitorCounts(ai, prevAi) {
  if (!ai) return [];
  const count = (a, name) => (a ? a.results.filter((r) => !r.error && r.competitorsNamed.includes(name)).length : null);
  return ai.competitors.map((name) => ({ name, now: count(ai, name), before: prevAi?.competitors.includes(name) ? count(prevAi, name) : null })).sort((a, b) => b.now - a.now);
}

/**
 * The competitors as the report shows them (part 4): per watched competitor how often
 * the answers name it this week, last week and at the baseline, with its record's
 * size and newest read; the record lines the newest check found changed or gone; the
 * lines older than the limit; the comparison pages and whether each needs a refresh.
 * `records` maps a slug to a parsed record, `check` is the newest competitors.json,
 * `comparisons` [{ route, competitor, live, stale, reasons }].
 */
export function competitorRows({ competitors, ai, prevAi, baseAi, records, check, comparisons = [], named = [], today, maxDays, slugOf, daysBetween }) {
  const count = (a, name) => (a ? a.results.filter((r) => !r.error && r.competitorsNamed.includes(name)).length : null);
  const watched = competitors.map((c) => {
    const r = records.get(slugOf(c.name));
    const reads = r ? r.lines.map((l) => l.source.read).sort() : [];
    return { name: c.name, now: ai?.competitors.includes(c.name) ? count(ai, c.name) : null, before: prevAi?.competitors.includes(c.name) ? count(prevAi, c.name) : null, base: baseAi?.competitors.includes(c.name) ? count(baseAi, c.name) : null, lines: r ? r.lines.length : null, oldestRead: reads[0] ?? null };
  });
  const current = new Map([...records.values()].flatMap((r) => r.lines.map((l) => [`${r.slug}\u0000${l.text.trim()}\u0000${l.source.url}\u0000${l.source.read}`, r])));
  const notHolding = (check?.lines || []).filter((l) => l.state !== 'holds' && current.has(`${l.slug}\u0000${l.text.trim()}\u0000${l.url}\u0000${l.read}`));
  const old = [...records.values()].flatMap((r) => r.lines.filter((l) => daysBetween(l.source.read, today) > maxDays).map((l) => ({ competitor: r.name, text: l.text, url: l.source.url, read: l.source.read })));
  return { watched, notHolding, old, comparisons, named, checked: check?.checkedAt ?? null };
}

/** The sites cited most in answers that neither name nor cite the product. */
export function citedInstead(ai, n) {
  if (!ai) return [];
  const counts = new Map();
  for (const r of ai.results.filter((x) => !x.error && !x.mentioned && !x.cited)) for (const d of r.citedDomains) counts.set(d, (counts.get(d) || 0) + 1);
  return [...counts.entries()].map(([domain, answers]) => ({ domain, answers })).sort((a, b) => b.answers - a.answers || a.domain.localeCompare(b.domain)).slice(0, n);
}

/**
 * The social post drafts as the report shows them: every one still waiting, and those
 * posted or dropped in the last four weeks, oldest first.
 */
export function postRows(posts, today) {
  const since = addDays(today, -28);
  return (posts || [])
    .filter((x) => x.status === 'drafted' || x.status === 'in-scheduler' || (x.posted?.on ?? x.dropped?.on ?? '') >= since)
    .map((x) => ({ ...x, networkName: SOCIAL_NETWORKS[x.network]?.name ?? x.network, where: postStatus(x) }));
}

/**
 * The mentions as the report shows them: { waiting, posted }. For each posted mention,
 * whether it was up when last checked, and this week's answers that cite its place or
 * the post itself (`citing`), with how many of those name the product (`naming`).
 * `answers` are the week's raw answers, `ai` its scored results.
 */
export function mentionRows(mentions, ai, answers, keyOf) {
  const scored = new Map((ai?.results || []).map((r) => [`${r.question}/${r.assistant}`, r]));
  const waiting = (mentions || []).filter((m) => m.status === 'drafted');
  const posted = (mentions || [])
    .filter((m) => m.status === 'posted')
    .map((m) => {
      const keys = new Set([m.place.key ?? keyOf(m.place.url), keyOf(m.posted.url)]);
      const hits = (answers || []).filter((a) => (a.citations || []).some((c) => keys.has(keyOf(c.url)))).map((a) => scored.get(`${a.questionId}/${a.assistant}`)).filter((r) => r && !r.error);
      const last = m.checks?.at(-1) ?? null;
      return { slug: m.slug, kind: m.kind, place: m.place.url, url: m.posted.url, on: m.posted.on, up: last ? last.up : null, namesProduct: last ? last.namesProduct : null, checked: last?.on ?? null, citing: ai ? hits.length : null, naming: ai ? hits.filter((r) => r.mentioned).length : null };
    });
  return { waiting, posted };
}

const ordinal = (n) => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`;

function answerCell(r) {
  if (!r) return '–';
  if (r.error) return 'failed';
  if (r.mentioned && r.cited) return `named ${ordinal(r.position)}, cited`;
  if (r.mentioned) return `named ${ordinal(r.position)}`;
  if (r.cited) return 'cited';
  return 'no';
}

/** The things the owner must act on this week, in plain words. */
export function needsYou({ product, index, ai, searchConnected, siteLive = true, search, missedAiWeeks, mentions, posts, competitors, tuning, appChanges, watch, facts = null, today }) {
  const out = [];
  // A claim about safety, legal standing, fraud or a named person comes first: the owner decides.
  for (const f of (facts?.findings || []).filter((x) => x.raised)) out.push(`An AI assistant says of ${product}: "${f.claims[0].claim}" (${[...new Set(f.claims.map((c) => label(c.assistant)))].join(', ')}, ${facts.week}). That is yours to decide on; nothing was drafted.`);
  if (siteLive && !searchConnected) out.push('Search Console is not connected, so this report has no search data and no index status. The weekly run walks you through it.');
  else if (search && !search.final) out.push(`Google's numbers for ${period(search.week)} are not final yet; the next run fetches them again.`);
  for (const p of index?.dropped || []) out.push(`Google dropped ${p.url} from its results: ${p.plain}.`);
  for (const s of ai?.skipped || []) out.push(`${label(s.assistant)} was not asked: its API key is missing.`);
  const failed = (ai?.results || []).filter((r) => r.error);
  if (failed.length) out.push(`${failed.length} AI answer${failed.length === 1 ? '' : 's'} failed (${[...new Set(failed.map((r) => label(r.assistant)))].join(', ')}); the next run asks again.`);
  if (missedAiWeeks?.length) out.push(`No AI check was taken in ${missedAiWeeks.join(', ')}; those weeks stay empty.`);
  if (mentions?.waiting.length) out.push(`${mentions.waiting.length} draft${mentions.waiting.length === 1 ? '' : 's'} for other sites wait${mentions.waiting.length === 1 ? 's' : ''} for you to post, or to tell the weekly run to drop: ${mentions.waiting.map((m) => m.place.url).join(', ')}.`);
  const waitingPosts = (posts || []).filter((x) => x.status === 'drafted').length;
  if (waitingPosts) out.push(`${waitingPosts} post${waitingPosts === 1 ? '' : 's'} for your social profiles wait${waitingPosts === 1 ? 's' : ''} for you to post, or to tell the weekly run to drop.`);
  const inScheduler = (posts || []).filter((x) => x.status === 'in-scheduler');
  const failedPosts = inScheduler.filter((x) => x.scheduler?.state === 'error').length;
  const toSchedule = inScheduler.filter((x) => !x.scheduler?.state || x.scheduler.state === 'draft').length;
  if (failedPosts) out.push(`${failedPosts} post${failedPosts === 1 ? '' : 's'} you approved failed to go out from your scheduler: open ${failedPosts === 1 ? 'it' : 'them'} there to see why.`);
  if (toSchedule) out.push(`${toSchedule} post${toSchedule === 1 ? '' : 's'} you approved wait${toSchedule === 1 ? 's' : ''} as ${toSchedule === 1 ? 'a draft' : 'drafts'} in your scheduler for you to schedule.`);
  for (const m of mentions?.posted || []) {
    if (m.up === false) out.push(`Your post at ${m.url} is gone; the site may have removed it.`);
    else if (m.up && m.namesProduct === false) out.push(`Your post at ${m.url} no longer names ${product}.`);
  }
  for (const c of competitors?.comparisons || []) {
    if (c.live && c.stale) out.push(`The page ${c.route} compares ${product} with ${c.competitor} on lines that no longer hold (${c.reasons.join('; ')}). The weekly run you type reads ${c.competitor}'s pages again and writes a refreshed brief and draft on a branch.`);
  }
  for (const t of tuning?.briefs || []) {
    if (!t.waiting || !['refresh', 'retire'].includes(t.kind)) continue;
    out.push(t.kind === 'retire'
      ? `The brief to retire ${t.route} (a redirect to ${t.redirectTo}) was written on ${t.written} and the redirect is not in place yet. Merge its branch, discovery/tune-${t.slug}, or tell the weekly run to drop it.`
      : `The refresh of ${t.route} was written on ${t.written} and its branch, discovery/tune-${t.slug}, is not merged yet. The page still says what no longer holds.`);
  }
  for (const r of appChanges?.pending || []) {
    if (r.notable === 0) continue;
    out.push(`The app's ${r.tag ? `release ${r.name}` : `changes up to ${r.date}`} has no changelog entry yet (${r.notable} change${r.notable === 1 ? '' : 's'} a buyer may notice). The weekly run you type writes it.`);
  }
  for (const i of watch?.urgent || []) {
    const n = daysUntil(today, i.due);
    out.push(`${i.sourceName} published "${i.title}"${i.url ? ` (${i.url})` : ''}, which sets ${i.due}, ${n} day${n === 1 ? '' : 's'} from now. Read what it asks of you${i.verdict?.verdict === 'explainer' ? '; the weekly run you type proposes an explainer of it' : ''}.`);
  }
  for (const t of watch?.texts || []) if (t.changed) out.push(`The official text of ${t.name} (${t.reference}), which ${t.route} explains, changed since it was read on ${t.read}. The weekly run you type reads it again and proposes an update to the page.`);
  for (const i of watch?.proposed || []) out.push(`From "${i.title}", the run proposes a new buyer question: "${i.verdict.question}". Tell the weekly run you type whether to add it to the set; nothing is written for it before you do.`);
  if (watch?.missing) out.push('There is no watch list yet, so nothing in your field (a new law, a regulator\'s decision, a tool\'s release) is followed. The weekly run you type drafts one for you to confirm.');
  if (ai && ai.competitors.length === 0) out.push(`No competitors are set, so the report cannot say who is named instead of ${product}. Tell the weekly run which ones to watch.`);
  return out;
}

const VERDICT_WORDS = { explainer: 'an explainer', tutorial: 'a tutorial', update: 'an update to a page', question: 'a new buyer question proposed', none: 'nothing' };

/**
 * The report. `data` = { week, today, product, questions (the set), search, prevSearch,
 * baseSearch, index, prevIndex, ai, prevAi, baseAi, baseline, siteChanges, searchConnected,
 * missedAiWeeks }. Returns { markdown, summary }.
 */
export function buildReport(data, d = DEFAULTS.report) {
  const { week, product, search, prevSearch, baseSearch, ai, prevAi, baseAi, baseline } = data;
  const idx = indexChanges(data.index, data.prevIndex);
  const cur = aiCounts(ai);
  const prev = aiCounts(prevAi);
  const base = aiCounts(baseAi);
  const L = [];

  L.push(`# Discovery report, week ${week}`, '');
  const searchNote = data.siteLive === false ? 'The site has no public address yet, so there are no Google numbers; they start once it is live and in Search Console.' : `Searches are Google's for ${search ? period(search.week) : 'no week yet'}.`;
  L.push(`${product}, written ${data.today}. ${searchNote} AI answers were asked ${ai ? `on ${ai.takenAt}` : 'not yet'}.${baseline ? ` The baseline is week ${baseline.week}.` : ' This week is the baseline.'}`, '');

  L.push('| | This week | Last week | Baseline |', '| --- | --- | --- | --- |');
  L.push(`| Shown in Google | ${search ? withChange(search.totals.impressions, prevSearch?.totals.impressions) : '–'} | ${num(prevSearch?.totals.impressions)} | ${num(baseSearch?.totals.impressions)} |`);
  L.push(`| Clicks from Google | ${search ? withChange(search.totals.clicks, prevSearch?.totals.clicks) : '–'} | ${num(prevSearch?.totals.clicks)} | ${num(baseSearch?.totals.clicks)} |`);
  const aiOf = (x) => (x?.generativeAi?.totals ? x.generativeAi.totals : null);
  const aiClicks = (x) => (aiOf(x) ? `${num(aiOf(x).clicks)} of ${num(x.totals.clicks)}` : '–');
  if (aiOf(search) || aiOf(prevSearch)) L.push(`| Of them, from Google's AI answers | ${aiClicks(search)} | ${aiClicks(prevSearch)} | ${aiClicks(baseSearch)} |`);
  L.push(`| AI answers that name ${cell(product)} | ${namedOf(cur)} | ${namedOf(prev)} | ${namedOf(base)} |`);
  L.push(`| AI answers that cite the site | ${cur ? `${cur.cited} of ${cur.answers}` : '–'} | ${prev ? `${prev.cited} of ${prev.answers}` : '–'} | ${base ? `${base.cited} of ${base.answers}` : '–'} |`);
  L.push('');
  const confirmed = googleUpdatesLine(search, prevSearch);
  if (confirmed) L.push(confirmed, '');

  const needs = needsYou({ product, index: idx, ai, searchConnected: data.searchConnected, siteLive: data.siteLive !== false, search, missedAiWeeks: data.missedAiWeeks, mentions: data.mentions, posts: data.posts, competitors: data.competitors, tuning: data.tuning, appChanges: data.appChanges, watch: data.watch, facts: data.facts, today: data.today });
  L.push('## What needs you', '');
  L.push(...(needs.length ? needs.map((n) => `- ${n}`) : ['Nothing this week.']), '');

  L.push('## Searches', '');
  if (!search) L.push(data.siteLive === false ? 'None until the site is live.' : 'No search data yet.', '');
  else {
    L.push(`What people searched on Google when your site showed up, ${period(search.week)}. "Shown" counts how often the site appeared in results; "position" is its average place, 1 being the top.`, '');
    const top = search.queries.slice(0, d.topSearches);
    const before = byQuery(prevSearch);
    if (top.length) {
      L.push('| Search | Shown | Clicks | Click rate | Position | Shown last week |', '| --- | --- | --- | --- | --- | --- |');
      for (const q of top) L.push(`| ${cell(q.query)} | ${num(q.impressions)} | ${num(q.clicks)} | ${pct(q.ctr)} | ${q.position ?? '–'} | ${num(before.get(q.query)?.impressions ?? (prevSearch ? 0 : null))} |`);
      L.push('');
    } else L.push('Google showed the site for no search this week.', '');
    const m = movers(search, prevSearch, d.movers);
    const list = (title, rows) => {
      if (!rows.length) return;
      L.push(`**${title}:** ${rows.map((r) => `${r.query} (${num(r.before)} → ${num(r.now)})`).join('; ')}.`, '');
    };
    list('Rising', m.rising);
    list('Falling', m.falling);
    if (m.fresh.length) L.push(`**New this week:** ${m.fresh.map((r) => `${r.query} (${num(r.now)})`).join('; ')}.`, '');
    const rare = rarelyClicked(search, d.rarelyClicked);
    if (rare.length) {
      L.push(`**Seen often, rarely clicked** (shown ${d.rarelyClicked.minImpressions} times or more, clicked ${pct(d.rarelyClicked.maxClickRate)} of the time or less): ${rare.map((q) => `${q.query} (${num(q.impressions)} shown, ${num(q.clicks)} click${q.clicks === 1 ? '' : 's'})`).join('; ')}. A better title or description for the page they land on may win those clicks.`, '');
    }
  }

  if (data.candidates) {
    L.push('## Pages worth adding', '');
    const fresh = data.candidates.filter((c) => !c.extend);
    const grow = data.candidates.filter((c) => c.extend);
    if (!data.candidates.length) L.push('No new pages this week: nothing passed the bar. That is a good outcome, not a gap: a page goes up only where buyers ask a question the site does not answer and the page can say more than what answers it now.', '');
    if (grow.length) {
      L.push('Questions a page the site has should answer, rather than a new page. Tell the weekly run which to add.', '');
      L.push('| Question | Add to | Why | What only the product can say |', '| --- | --- | --- | --- |');
      for (const c of grow) L.push(`| ${cell(c.question)} | ${cell(c.extend)} | ${cell(c.evidence)} | ${cell(c.unique)} |`);
      L.push('');
    }
    if (fresh.length) {
      L.push(`Questions buyers ask that no page of the site can hold, with the evidence. Tell the weekly run which to write: ${DEFAULTS.maxNewPages} new pages in ${DEFAULTS.newPagesWeeks} weeks at most, and none is fine.`, '');
      L.push('| Question | Why | What only the product can say |', '| --- | --- | --- |');
      for (const c of fresh) L.push(`| ${cell(c.question)}${c.competitor ? ` (a comparison with ${cell(c.competitor)})` : ''} | ${cell(c.evidence)} | ${cell(c.unique)} |`);
      L.push('');
    }
  }

  if (data.pagesAdded?.length) {
    L.push('## Pages added', '');
    L.push('| Page | Live since | In Google | Its searches: shown, clicks | AI answers naming the product | Answers citing the page |', '| --- | --- | --- | --- | --- | --- |');
    for (const p of data.pagesAdded) {
      if (!p.url) {
        L.push(`| ${cell(p.route)} | not live yet | – | – | – | – |`);
        continue;
      }
      L.push(`| ${cell(p.route)} | ${p.liveSince} | ${cell(p.indexed ?? '–')} | ${num(p.shown)}, ${num(p.clicks)} | ${p.of ? `${p.named} of ${p.of}` : '–'} | ${p.of ? p.citesPage : '–'} |`);
    }
    L.push('');
    const quiet = data.pagesAdded.filter((p) => p.quiet);
    if (quiet.length) L.push(`**Moved nothing in ${d.quietWeeks ?? DEFAULTS.pageQuietWeeks} weeks:** ${quiet.map((p) => p.route).join(', ')}. Worth reworking or retiring; until then the site takes no new page.`, '');
  }

  const tu = data.tuning;
  if (tu) {
    L.push('## Tuning', '');
    L.push(`Fixes to the pages already on the site. Each leaves as a brief on a branch, and whoever builds the site makes the change once you merge it. A fix is judged by its page's numbers in the ${DEFAULTS.tuneWeeks} weeks before it went live against the ${DEFAULTS.tuneWeeks} weeks after.`, '');
    if (tu.picks.length) {
      L.push('**Worth a fix this week:**', '', '| Page | Fix | Why |', '| --- | --- | --- |');
      for (const p of tu.picks) L.push(`| ${cell(p.route)} | ${FIX[p.kind]} | ${cell(p.why.join(' '))} |`);
      L.push('');
    }
    if (tu.briefs.length) {
      L.push('| Page | Fix | Written | Live | Shown: before, after | Clicks: before, after | Click rate: before, after | What it shows |', '| --- | --- | --- | --- | --- | --- | --- | --- |');
      for (const t of tu.briefs) {
        const live = t.liveSince ? `since ${t.liveSince}` : t.live === null ? 'not checked yet' : `not yet (${cell(t.detail)})`;
        const two = (f, fmt) => (t.before || t.after ? `${t.before ? fmt(t.before[f]) : '–'}, ${t.after ? fmt(t.after[f]) : '–'}` : '–');
        const shows = !t.liveSince ? '–' : t.state === 'too early' ? `too early: ${t.weeksAfter} of ${DEFAULTS.tuneWeeks} weeks after` : t.state === 'noise' ? 'no change beyond noise' : t.state === 'no numbers before' ? 'no numbers from before' : t.state === 'up' ? 'more clicks' : 'fewer clicks';
        L.push(`| ${cell(t.route)}${t.kind === 'retire' ? ` → ${cell(t.redirectTo)}` : ''} | ${FIX[t.kind]} | ${t.written} | ${live} | ${two('impressions', num)} | ${two('clicks', num)} | ${two('ctr', pct)} | ${shows} |`);
      }
      L.push('');
      L.push(`A retired page is measured by the page it now leads to. A change of fewer than ${DEFAULTS.tuneNoiseClicks} clicks is noise.`, '');
    }
  }

  const ac = data.appChanges;
  if (ac && (ac.pending.length || ac.entries.length || ac.articles.length)) {
    L.push('## App changes', '');
    L.push(`What changed in ${cell(product)}'s app, from its commits. Each release a buyer would notice gets a changelog entry, and the pages that describe a changed feature get an update. Rarely, a change that answers a buyer question in depth gets an article with screenshots of the real app (${DEFAULTS.maxArticles} in ${DEFAULTS.newPagesWeeks} weeks at most, and none is fine). Each waits on a branch for you to merge.`, '');
    if (ac.pending.length) {
      L.push('**Without an entry yet:**', '', '| Release | Date | Commits | A buyer may notice |', '| --- | --- | --- | --- |');
      for (const r of ac.pending) L.push(`| ${cell(r.name)} | ${r.date} | ${num(r.commits)} | ${num(r.notable)} |`);
      L.push('');
    }
    if (ac.entries.length) {
      L.push('| Changelog entry | Released | Written | Changes |', '| --- | --- | --- | --- |');
      for (const e of ac.entries) L.push(`| ${cell(e.release)} | ${e.released} | ${e.written} | ${num(e.changes)} |`);
      L.push('');
    }
    if (ac.articles.length) {
      L.push('| Article | About | Written | Live |', '| --- | --- | --- | --- |');
      for (const a of ac.articles) L.push(`| ${cell(a.route)} | ${cell(a.release)} | ${a.written} | ${a.live ? 'yes' : 'not yet'} |`);
      L.push('');
    }
  }

  const wt = data.watch;
  if (wt && !wt.missing && (wt.items.length || wt.failed.length || wt.dropped.length || wt.baseline.length)) {
    L.push('## News in your field', '');
    L.push(`What the sources on the watch list published since the last run, in ${cell(product)}'s regions (${(wt.regions || []).join(', ')}). A new law or a regulator's decision may get an explainer built from the official text, a new tool or topic a tutorial where it answers a buyer question, and a change a page the site has describes gets an update. News is a signal, never a source a page cites; most weeks nothing here needs a page, and that is fine.`, '');
    if (wt.items.length) {
      L.push('| Source | Item | Sets a date | What the run made of it |', '| --- | --- | --- | --- |');
      for (const i of wt.items) L.push(`| ${cell(i.sourceName)} | ${cell(i.url ? `[${i.title}](${i.url})` : i.title)} | ${i.due ?? '–'} | ${i.verdict ? cell(`${VERDICT_WORDS[i.verdict.verdict]}: ${i.verdict.note}`) : 'not weighed yet'} |`);
      L.push('');
    } else L.push('Nothing new this week.', '');
    if (wt.baseline.length) L.push(`Read for the first time: ${wt.baseline.map(cell).join(', ')}. What they show now is noted; from the next run, only what is new counts.`, '');
    if (wt.failed.length) L.push(`Did not answer: ${wt.failed.map((f) => `${cell(f.name)} (${f.error})`).join(', ')}. The next run tries again.`, '');
    if (wt.dropped.length) L.push(`Left out, outside your regions: ${wt.dropped.map((d) => cell(d.name)).join(', ')}. The weekly run you type proposes a list without them.`, '');
  }

  const ms = data.mentions;
  if (data.places?.length || ms?.waiting.length || ms?.posted.length) {
    L.push('## Mentions on other sites', '');
    L.push(`Pages that AI assistants cite when they answer without naming ${cell(product)}, and the drafts written for them. You post each draft yourself; nothing is posted for you.`, '');
    if (data.places?.length) {
      L.push('**Worth a mention this week:**', '', '| Place | Draft | Why |', '| --- | --- | --- |');
      for (const p of data.places) L.push(`| ${cell(p.url)} | ${p.kind} | ${cell(p.evidence)} |`);
      L.push('');
    }
    if (ms?.waiting.length) {
      L.push('**Waiting for you to post:**', '', '| Place | Draft | Written |', '| --- | --- | --- |');
      for (const m of ms.waiting) L.push(`| ${cell(m.place.url)} | ${m.kind} | ${m.written} |`);
      L.push('');
    }
    if (ms?.posted.length) {
      L.push('**Posted:**', '', '| Post | Posted | Still up | Answers citing it this week | Of those, naming the product |', '| --- | --- | --- | --- | --- |');
      for (const m of ms.posted) L.push(`| ${cell(m.url)} | ${m.on} | ${m.up === null ? 'not checked yet' : m.up ? (m.namesProduct ? `yes (${m.checked})` : `yes, without the product (${m.checked})`) : `no (${m.checked})`} | ${num(m.citing)} | ${num(m.naming)} |`);
      L.push('');
    }
  }

  if (data.posts?.length) {
    L.push('## Posts for your social profiles', '');
    L.push(`Drafts for ${cell(product)}'s own profiles, about the pages the site published and the news worth acting on. You post each one yourself, or schedule it yourself where you had it sent to your scheduler; the plugin publishes nothing.`, '');
    L.push('| Network | About | Written | Where it stands |', '| --- | --- | --- | --- |');
    for (const x of data.posts) L.push(`| ${cell(x.networkName)} | ${cell(x.kind === 'article' ? `the page ${x.route}` : `"${x.itemTitle}"`)} | ${x.written} | ${cell(x.where)} |`);
    L.push('');
  }

  L.push('## Pages', '');
  if (search?.pages?.length) {
    const aiPages = search.generativeAi?.pages ? new Map(search.generativeAi.pages.map((p) => [p.page, p])) : null;
    if (aiPages) {
      L.push(`"In AI answers" counts the clicks and showings that came from Google's AI Overviews and AI Mode. They are already part of the page's own numbers, not added on top.`, '');
      L.push('| Page | Clicks | Shown | In AI answers: clicks | In AI answers: shown |', '| --- | --- | --- | --- | --- |');
      for (const p of search.pages.slice(0, d.topSearches)) L.push(`| ${cell(p.page)} | ${num(p.clicks)} | ${num(p.impressions)} | ${num(aiPages.get(p.page)?.clicks ?? 0)} | ${num(aiPages.get(p.page)?.impressions ?? 0)} |`);
    } else {
      L.push('| Page | Clicks | Shown |', '| --- | --- | --- |');
      for (const p of search.pages.slice(0, d.topSearches)) L.push(`| ${cell(p.page)} | ${num(p.clicks)} | ${num(p.impressions)} |`);
    }
    L.push('');
  }
  if (!idx) L.push(data.siteLive === false ? 'None until the site is live.' : 'No index status taken yet.', '');
  else {
    L.push(`${num(data.index.counts.indexed)} of ${num(data.index.counts.pages)} pages in the sitemap are in Google${data.index.capped ? ` (the first ${num(data.index.counts.pages)} of ${num(data.index.capped)} were checked)` : ''}.`, '');
    if (idx.notIndexed.length) {
      L.push('| Not in Google | What Google says | Since |', '| --- | --- | --- |');
      for (const p of idx.notIndexed) L.push(`| ${cell(p.url)} | ${cell(p.plain)} | ${p.isNew ? 'this week' : 'before this week'} |`);
      L.push('');
    }
    if (idx.added.length) L.push(`**Newly in Google:** ${idx.added.map((p) => p.url).join(', ')}.`, '');
    if (data.index.errors?.length) L.push(`${data.index.errors.length} page${data.index.errors.length === 1 ? '' : 's'} could not be checked this week.`, '');
  }

  if (data.access) {
    L.push('### Can AI search read the site', '');
    const a = data.access;
    if (a.warnings.length) {
      L.push(`What may keep ${cell(product)}'s pages out of search and AI answers, from ${a.robotsFrom === 'the live site' ? "the site's robots.txt and its pages as served" : a.robotsFrom === 'the source folder' ? 'the robots.txt in the site\'s source folder' : 'the site'}. The fix is the site's own (its robots.txt, or how its pages are built); nothing was changed.`, '');
      for (const w of a.warnings) L.push(`- ${w}`);
      L.push('');
    } else L.push(`The crawlers behind ChatGPT, Claude, Perplexity, Google and Bing may read the homepage${a.routes.length > 1 ? ` and the ${a.routes.length - 1} page${a.routes.length === 2 ? '' : 's'} written from a brief` : ''}${a.pages.length ? ', and those pages hold their words before any JavaScript runs' : ''}.`, '');
    const blocked = a.crawlers.filter((c) => c.kind === 'training' && c.barred.some((b) => b.route === '/'));
    if (blocked.length) L.push(`Crawlers that gather text to train models are turned away (${blocked.map((c) => c.token).join(', ')}). That is your choice to make, and it keeps the site in AI search.`, '');
    const noTrain = a.crawlers.filter((c) => c.signals?.['ai-train'] === 'no' && !blocked.includes(c));
    if (noTrain.length) L.push(`robots.txt asks that the site's pages not be used to train AI models ("Content-Signal: ai-train=no"). That is your choice to make too, and it keeps the site in AI answers.`, '');
  }

  L.push('## AI answers', '');
  if (!ai) L.push('No AI check taken this week.', '');
  else {
    L.push(`Each question of the set (version ${ai.questionsVersion}) was asked once to each assistant, as a buyer would ask it. "Named 2nd" means ${cell(product)} was the second product the answer named.`, '');
    L.push('| Assistant | Named | Cited the site | Named last week |', '| --- | --- | --- | --- |');
    for (const a of ai.assistants) {
      const mine = ai.results.filter((r) => r.assistant === a && !r.error);
      const theirs = prevAi?.results.filter((r) => r.assistant === a && !r.error);
      L.push(`| ${label(a)} | ${mine.filter((r) => r.mentioned).length} of ${mine.length} | ${mine.filter((r) => r.cited).length} | ${theirs?.length ? `${theirs.filter((r) => r.mentioned).length} of ${theirs.length}` : '–'} |`);
    }
    L.push('');
    const qs = (data.questions?.questions || []).filter((q) => q.kind !== 'fact');
    if (qs.length) {
      L.push(`| Question | ${ai.assistants.map(label).join(' | ')} |`, `| --- | ${ai.assistants.map(() => '---').join(' | ')} |`);
      for (const q of qs) L.push(`| ${cell(q.text)} | ${ai.assistants.map((a) => answerCell(ai.results.find((r) => r.question === q.id && r.assistant === a))).join(' | ')} |`);
      L.push('');
    }
    if (data.facts) L.push(...factsSection(data.facts, product, label));
    const comp = competitorCounts(ai, prevAi);
    if (comp.length) {
      L.push('| Named instead | Answers | Last week |', '| --- | --- | --- |');
      for (const c of comp) L.push(`| ${cell(c.name)} | ${c.now} | ${c.before ?? '–'} |`);
      L.push('');
    }
    const inst = citedInstead(ai, d.topCitedSites);
    if (inst.length) L.push(`**Sites cited where ${cell(product)} is not:** ${inst.map((s) => `${s.domain} (${s.answers})`).join(', ')}. These are the places other sites' mentions would count most${ms ? '; "Mentions on other sites" lists the pages' : ''}.`, '');
    if (cur && prev) {
      const delta = cur.named - prev.named;
      L.push(Math.abs(delta) <= d.noiseAnswers ? `The change from last week (${delta >= 0 ? '+' : '−'}${Math.abs(delta)}) is within what varies from run to run.` : `${cell(product)} is named in ${Math.abs(delta)} ${delta > 0 ? 'more' : 'fewer'} answers than last week.`, '');
    }
  }

  const cs = data.competitors;
  if (cs?.watched.length) {
    L.push('## Competitors', '');
    L.push(`The products watched beside ${cell(product)}: how often the AI answers name each, and what their own pages said when last read. Every line of a competitor's record rests on a page and the date it was read; a comparison page shows those dates.`, '');
    L.push('| Competitor | Named this week | Last week | Baseline | Its record |', '| --- | --- | --- | --- | --- |');
    for (const c of cs.watched) L.push(`| ${cell(c.name)} | ${num(c.now)} | ${num(c.before)} | ${num(c.base)} | ${c.lines === null ? 'none yet' : `${c.lines} line${c.lines === 1 ? '' : 's'}, oldest read ${c.oldestRead}`} |`);
    L.push('');
    if (cs.notHolding.length) {
      L.push(`**No longer what their pages say** (checked ${cs.checked}):`, '');
      for (const l of cs.notHolding) L.push(`- ${l.competitor}: "${l.text}" (${l.url}, read ${l.read}): ${l.state === 'gone' ? `the page is gone (${l.why})` : `the page no longer holds ${l.missing.join(', ')}`}.`);
      L.push('');
    } else if (cs.checked) L.push(`Every line still held when their pages were read on ${cs.checked}.`, '');
    if (cs.old.length) L.push(`**Read more than ${d.competitorLineMaxDays ?? DEFAULTS.competitorLineMaxDays} days ago:** ${cs.old.map((l) => `${l.competitor}: "${l.text}" (read ${l.read})`).join('; ')}. A comparison may not rest on them until their page is read again.`, '');
    if (cs.named.length) L.push(`**Named in this week's answers, not watched:** ${cs.named.map((n) => `${n.name} (${n.domain}, ${n.answers} answer${n.answers === 1 ? '' : 's'})`).join(', ')}. Tell the weekly run to watch one, and the report counts it from then on.`, '');
    if (cs.comparisons.length) {
      L.push('| Comparison page | With | Live | Its lines |', '| --- | --- | --- | --- |');
      for (const c of cs.comparisons) L.push(`| ${cell(c.route)} | ${cell(c.competitor)} | ${c.live ? 'yes' : 'not yet'} | ${c.stale ? `need a refresh: ${cell(c.reasons.join('; '))}` : 'hold'} |`);
      L.push('');
    }
  }

  if (data.siteChanges !== undefined) L.push('## What changed on the site', '');
  if (data.siteChanges === undefined) {
    // no site folder known: the section is left out
  } else if (data.siteChanges === null) L.push('The site\'s changes could not be read.', '');
  else if (!data.siteChanges.length) L.push(`No change to the site since ${shortDate(data.changesSince)}.`, '');
  else L.push(...data.siteChanges.map((c) => `- ${c.date}: ${c.subject}`), '');

  L.push('## How far to trust this', '');
  L.push('- Google\'s numbers come in two to three days late, so the newest search week shown is the last full week before that.');
  if (data.access) L.push('- The check of AI crawlers reads robots.txt and the pages as an ordinary visitor. A firewall or CDN setting that turns away only the real crawlers does not show in it.');
  L.push('- AI answers vary from one asking to the next. A change of one or two answers is noise; a change that holds for several weeks is news.');
  L.push('- The AI check uses each assistant\'s API with web search on. It comes close to what a buyer sees, but the apps add memory and personal settings. Google\'s AI Overviews and AI Mode are not asked: what they showed and sent comes from Search Console, which gives no searches for them.');
  L.push('');

  const summary = {
    week,
    siteLive: data.siteLive !== false,
    shown: search ? { now: search.totals.impressions, before: prevSearch?.totals.impressions ?? null } : null,
    clicks: search ? { now: search.totals.clicks, before: prevSearch?.totals.clicks ?? null } : null,
    named: cur ? { now: cur.named, of: cur.answers, before: prev?.named ?? null } : null,
    needsYou: needs,
  };
  return { markdown: L.join('\n'), summary };
}

/** The report's headline as plain lines, for the run to tell the owner. */
export function headline(summary) {
  const vs = (x) => {
    if (!x || x.before === null) return '';
    const c = change(x.now, x.before);
    return c === 'same' ? ' (same as last week)' : ` (${c} on last week)`;
  };
  return [
    summary.shown ? `Shown in Google: ${num(summary.shown.now)}${vs(summary.shown)}` : `Shown in Google: ${summary.siteLive === false ? 'none until the site is live' : 'no search data yet'}`,
    summary.clicks ? `Clicks from Google: ${num(summary.clicks.now)}${vs(summary.clicks)}` : null,
    summary.named ? `AI answers that name the product: ${summary.named.now} of ${summary.named.of}${summary.named.before !== null ? ` (last week ${summary.named.before})` : ''}` : 'AI answers: not asked this week',
    ...(summary.needsYou.length ? summary.needsYou.map((n) => `Needs you: ${n}`) : ['Needs you: nothing this week']),
  ].filter(Boolean);
}
