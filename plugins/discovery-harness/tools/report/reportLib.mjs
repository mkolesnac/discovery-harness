/**
 * The pure half of `discovery-harness report`: the week's report, in Markdown, from the
 * history. Every number in it is read from the history; a number the history lacks is
 * shown as missing, with the reason, never estimated.
 */
import { ASSISTANTS, DEFAULTS } from '../../lib/defaults.mjs';
import { weekRange } from '../../lib/weeks.mjs';
import { isIndexed } from '../index-status/indexStatusLib.mjs';

const nf = new Intl.NumberFormat('en-US');
const num = (n) => (n === null || n === undefined ? '–' : nf.format(Math.round(n)));
const pct = (n) => `${(n * 100).toFixed(1)}%`;
const label = (a) => ASSISTANTS[a]?.label ?? a;
const cell = (s) => String(s).replace(/\|/g, '\\|');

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

/** The sites cited most in answers that neither name nor cite the product. */
export function citedInstead(ai, n) {
  if (!ai) return [];
  const counts = new Map();
  for (const r of ai.results.filter((x) => !x.error && !x.mentioned && !x.cited)) for (const d of r.citedDomains) counts.set(d, (counts.get(d) || 0) + 1);
  return [...counts.entries()].map(([domain, answers]) => ({ domain, answers })).sort((a, b) => b.answers - a.answers || a.domain.localeCompare(b.domain)).slice(0, n);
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
export function needsYou({ product, index, ai, searchConnected, siteLive = true, search, missedAiWeeks, mentions }) {
  const out = [];
  if (siteLive && !searchConnected) out.push('Search Console is not connected, so this report has no search data and no index status. The weekly run walks you through it.');
  else if (search && !search.final) out.push(`Google's numbers for ${period(search.week)} are not final yet; the next run fetches them again.`);
  for (const p of index?.dropped || []) out.push(`Google dropped ${p.url} from its results: ${p.plain}.`);
  for (const s of ai?.skipped || []) out.push(`${label(s.assistant)} was not asked: its API key is missing.`);
  const failed = (ai?.results || []).filter((r) => r.error);
  if (failed.length) out.push(`${failed.length} AI answer${failed.length === 1 ? '' : 's'} failed (${[...new Set(failed.map((r) => label(r.assistant)))].join(', ')}); the next run asks again.`);
  if (missedAiWeeks?.length) out.push(`No AI check was taken in ${missedAiWeeks.join(', ')}; those weeks stay empty.`);
  if (mentions?.waiting.length) out.push(`${mentions.waiting.length} draft${mentions.waiting.length === 1 ? '' : 's'} for other sites wait${mentions.waiting.length === 1 ? 's' : ''} for you to post, or to tell the weekly run to drop: ${mentions.waiting.map((m) => m.place.url).join(', ')}.`);
  for (const m of mentions?.posted || []) {
    if (m.up === false) out.push(`Your post at ${m.url} is gone; the site may have removed it.`);
    else if (m.up && m.namesProduct === false) out.push(`Your post at ${m.url} no longer names ${product}.`);
  }
  if (ai && ai.competitors.length === 0) out.push(`No competitors are set, so the report cannot say who is named instead of ${product}. Tell the weekly run which ones to watch.`);
  return out;
}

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
  L.push(`| AI answers that name ${cell(product)} | ${namedOf(cur)} | ${namedOf(prev)} | ${namedOf(base)} |`);
  L.push(`| AI answers that cite the site | ${cur ? `${cur.cited} of ${cur.answers}` : '–'} | ${prev ? `${prev.cited} of ${prev.answers}` : '–'} | ${base ? `${base.cited} of ${base.answers}` : '–'} |`);
  L.push('');

  const needs = needsYou({ product, index: idx, ai, searchConnected: data.searchConnected, siteLive: data.siteLive !== false, search, missedAiWeeks: data.missedAiWeeks, mentions: data.mentions });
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

  if (data.candidates?.length) {
    L.push('## Pages worth adding', '');
    L.push(`Questions buyers ask that the site does not answer yet, with the evidence. Tell the weekly run which to write (${DEFAULTS.maxPagesPerWeek} a week at most).`, '');
    L.push('| Question | Why | What only the product can say |', '| --- | --- | --- |');
    for (const c of data.candidates) L.push(`| ${cell(c.question)} | ${cell(c.evidence)} | ${cell(c.unique)} |`);
    L.push('');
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
    if (quiet.length) L.push(`**Moved nothing in ${d.quietWeeks ?? DEFAULTS.pageQuietWeeks} weeks:** ${quiet.map((p) => p.route).join(', ')}. Worth reworking or retiring.`, '');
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

  L.push('## Pages', '');
  if (search?.pages?.length) {
    L.push('| Page | Clicks | Shown |', '| --- | --- | --- |');
    for (const p of search.pages.slice(0, d.topSearches)) L.push(`| ${cell(p.page)} | ${num(p.clicks)} | ${num(p.impressions)} |`);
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
    const qs = data.questions?.questions || [];
    if (qs.length) {
      L.push(`| Question | ${ai.assistants.map(label).join(' | ')} |`, `| --- | ${ai.assistants.map(() => '---').join(' | ')} |`);
      for (const q of qs) L.push(`| ${cell(q.text)} | ${ai.assistants.map((a) => answerCell(ai.results.find((r) => r.question === q.id && r.assistant === a))).join(' | ')} |`);
      L.push('');
    }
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

  if (data.siteChanges !== undefined) L.push('## What changed on the site', '');
  if (data.siteChanges === undefined) {
    // no site folder known: the section is left out
  } else if (data.siteChanges === null) L.push('The site\'s changes could not be read.', '');
  else if (!data.siteChanges.length) L.push(`No change to the site since ${shortDate(data.changesSince)}.`, '');
  else L.push(...data.siteChanges.map((c) => `- ${c.date}: ${c.subject}`), '');

  L.push('## How far to trust this', '');
  L.push('- Google\'s numbers come in two to three days late, so the newest search week shown is the last full week before that.');
  L.push('- AI answers vary from one asking to the next. A change of one or two answers is noise; a change that holds for several weeks is news.');
  L.push('- The AI check uses each assistant\'s API with web search on. It comes close to what a buyer sees, but the apps add memory and personal settings, and Google\'s AI Overviews are not checked.');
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
