/**
 * A social post draft: text for the owner to post on the product's own profile on a
 * social network (LinkedIn, X, Bluesky, Threads, Mastodon, Facebook), so the people who
 * follow it read what the site published. Written by `discovery-harness posts write`
 * alone, kept outside git under `<state>/posts/<slug>.json` with a readable copy beside
 * it (`<slug>.md`). The plugin never posts it: the owner does, then says where.
 *
 * Its kinds:
 *
 *   article  about a page of the site that is live: it leads with one thing the page's
 *            brief says (its finding) and links to the page
 *   news     about an item of the watch list a weekly run weighed as worth acting on (a
 *            new rule, a decision, a release): it rests on the official page, never on
 *            a news story
 *
 * Its JSON (`posts write`'s stdin):
 *
 *   { "kind", "network": "linkedin", "language": "en", "article": "<brief slug>" or
 *     "item": "<watch item id>", "claims": [<claim>], "mustNot": [<claim>], "text":
 *     "<the post>", "linkInComment": false }
 *
 * An article post's claims are the brief's own, by their text ({ "text" }); the first is
 * the finding the post leads with. A news post's claim is { "text", "fact" } or
 * { "text", "source": { "url", "read" } }, as in a page brief, and one of them rests on
 * the item's own page. `checkPost` holds a draft to the plugin's rules; `formatPost` is
 * the copy the owner reads.
 */
import { DEFAULTS, POST_KINDS, SCHEDULERS, SOCIAL_NETWORKS } from './defaults.mjs';
import { basisText, checkPage, claimProblems, says } from './brief.mjs';
import { newsSourceProblems } from './watch.mjs';
import { weekOf } from './weeks.mjs';

const URLS = /https?:\/\/[^\s<>()"']+[^\s<>()"'.,;:!?]/g;
const HASHTAG = /(^|\s)#[\p{L}\p{N}_]+/gu;
const norm = (s) => (s || '').toLowerCase().replace(/\s+/g, ' ').trim();
const normUrl = (u) => (u || '').replace(/[#?].*$/, '').replace(/\/+$/, '').toLowerCase();

/** The addresses a text holds. */
export const linksIn = (text) => [...(text || '').matchAll(URLS)].map((m) => m[0]);

/** The hashtags a text holds, without their #. */
export const hashtagsIn = (text) => [...(text || '').matchAll(HASHTAG)].map((m) => m[0].trim().slice(1));

/** A post's length as its network counts it: characters, each link as the network counts one. */
export function postLength(text, network) {
  const n = SOCIAL_NETWORKS[network];
  const t = n?.linkChars ? (text || '').replace(URLS, 'x'.repeat(n.linkChars)) : text || '';
  return [...t].length;
}

/** Every claim of a brief's page, the brief's own form kept. */
export function articleClaims(brief) {
  return [...(brief.claims || []), ...(brief.adds || []), ...(brief.unique || []), ...(brief.change?.claims || []), ...(brief.research?.claims || [])];
}

/** The day a brief's page last changed: its refresh, else its writing. */
export const versionOf = (brief) => brief.refreshed ?? brief.written ?? null;

/** What a post is about, as one key: the brief's slug and its version, or the item's id. */
export const subjectOf = (p) => (p.kind === 'article' ? `article:${p.article}:${p.version ?? ''}` : `news:${p.item}`);

/** A slug for a new draft, unique among `taken`. */
export function postSlug(p, taken = []) {
  const base = [p.kind, p.network, p.kind === 'article' ? p.article : p.item].filter(Boolean).join('-').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/-+/g, '-').slice(0, 70);
  let slug = base;
  for (let i = 2; taken.includes(slug); i++) slug = `${base}-${i}`;
  return slug;
}

/**
 * The settings' profiles, the network checked and the address its form: problems, one
 * line each.
 */
export function socialProblems(social) {
  const errors = [];
  const seen = new Set();
  for (const s of social || []) {
    const n = SOCIAL_NETWORKS[s.network];
    if (!n) errors.push(`"${s.network}" is none of ${Object.keys(SOCIAL_NETWORKS).join(', ')}`);
    else if (!n.profile.test(s.profile || '')) errors.push(`${s.profile} is not the address of a profile on ${n.name}`);
    if (seen.has(s.network)) errors.push(`${s.network} is named twice: one profile a network`);
    seen.add(s.network);
  }
  return errors;
}

/**
 * The product's profiles the site links to, from its source's text: one per network
 * where the site links to exactly one. [{ network, profile }].
 */
export function profilesIn(text) {
  const found = new Map();
  const NOT = /\/(share|sharer|intent|dialog|plugins|tr|hashtag|search|home|login|feed|in)(\/|\.php|$)/i;
  for (const raw of (text || '').match(URLS) || []) {
    const url = raw.replace(/\/+$/, '').replace(/^http:/, 'https:');
    let path;
    try {
      path = new URL(url).pathname;
    } catch {
      continue;
    }
    if (NOT.test(path)) continue;
    for (const [network, n] of Object.entries(SOCIAL_NETWORKS)) {
      if (network === 'mastodon') continue; // any server's address: too wide to read from a page
      if (!n.profile.test(url)) continue;
      const at = found.get(network) ?? new Set();
      at.add(url.replace(/^https:\/\/twitter\.com/, 'https://x.com'));
      found.set(network, at);
    }
  }
  return [...found.entries()].filter(([, s]) => s.size === 1).map(([network, s]) => ({ network, profile: [...s][0] }));
}

/**
 * The draft's problems, one line each: empty when it may be written. The context:
 * `social` (the settings' profiles), `today`, `existing` (every draft already written),
 * `siteUrl`; for an article, `brief` (parsed, or null where there is none) and `live`
 * (its address on the site, or null); for news, `item` (the watch item, with its
 * `sourceKind` and `verdict`, or null), `factSections` and `watchList`.
 */
export function checkPost(p, ctx) {
  const { social = [], today, existing = [], siteUrl = null } = ctx;
  const maxPerWeek = ctx.maxPerWeek ?? DEFAULTS.maxPostsPerWeek;
  const maxNews = ctx.maxNewsPerWeek ?? DEFAULTS.maxNewsPostsPerWeek;
  const maxTags = ctx.maxHashtags ?? DEFAULTS.postMaxHashtags;
  const errors = [];
  if (!POST_KINDS.includes(p.kind)) return [`the kind "${p.kind ?? ''}" is none of ${POST_KINDS.join(', ')}`];
  const net = SOCIAL_NETWORKS[p.network];
  if (!social.length) return ['the settings name no social profile: setup sets them (--set social=…)'];
  if (!social.some((s) => s.network === p.network)) return [`the network "${p.network ?? ''}" is none the settings name a profile on (${social.map((s) => s.network).join(', ')})`];
  if (!/^[a-z]{2}$/.test(p.language ?? '')) errors.push('no language (two letters, such as en)');
  const text = p.text ?? '';
  if (!text.trim()) errors.push('the post has no text');
  if (!p.claims?.length) errors.push('the post rests on no claim: the first is the finding it leads with');

  const allowedLinks = [];
  let claims = p.claims || [];
  if (p.kind === 'article') {
    const b = ctx.brief;
    if (!p.article) return [...errors, 'an article post names the brief of its page, as "article"'];
    if (!b) return [...errors, `there is no brief ${p.article}`];
    if (!ctx.live) return [...errors, `the page ${b.route} is not live yet: a post links to a page readers can open`];
    if (b.language && p.language && b.language !== p.language) errors.push(`the post is in ${p.language}, its page in ${b.language}`);
    const own = articleClaims(b);
    claims = claims.map((c) => own.find((o) => norm(o.text) === norm(typeof c === 'string' ? c : c?.text)) ?? null);
    for (const [i, c] of (p.claims || []).entries()) if (!claims[i]) errors.push(`claim "${String(typeof c === 'string' ? c : c?.text ?? '').slice(0, 60)}" is none of the brief's: a post says only what its page says`);
    claims = claims.filter(Boolean);
    allowedLinks.push(ctx.live);
    if (p.linkInComment) {
      if (linksIn(text).some((l) => normUrl(l) === normUrl(ctx.live))) errors.push('the link goes in the first comment, so the text does not hold it');
    } else if (!linksIn(text).some((l) => normUrl(l) === normUrl(ctx.live))) errors.push(`the post links to its page: ${ctx.live} (or set "linkInComment": true)`);
    const version = versionOf(b);
    if (existing.some((e) => e.kind === 'article' && e.article === p.article && e.version === version && e.network === p.network)) errors.push(`the page has a ${net.name} post already${b.refreshed ? ' since its refresh' : ''}`);
  } else {
    const it = ctx.item;
    if (!p.item) return [...errors, 'a news post names the watch-list item it is about, as "item"'];
    if (!it) return [...errors, `no week of the watch list holds the item ${p.item}`];
    if (it.sourceKind === 'news') errors.push('the item is a news story: news is a signal, never what a post rests on; post about the official page it reports on');
    if (!it.verdict || it.verdict.verdict === 'none') errors.push('the weekly run weighed the item as nothing to act on: a post is about an item worth an explainer, an update, a tutorial or a question');
    for (const c of claims) errors.push(...claimProblems('claim', c, ctx.factSections || {}));
    for (const c of p.mustNot || []) errors.push(...claimProblems('must not', c, ctx.factSections || {}));
    errors.push(...newsSourceProblems(claims, ctx.watchList));
    if (it.url && !claims.some((c) => c.source && normUrl(c.source.url) === normUrl(it.url))) errors.push(`no claim rests on the item's own page (${it.url}), read before drafting`);
    if (it.url) allowedLinks.push(it.url);
    if (existing.some((e) => e.kind === 'news' && e.item === p.item && e.network === p.network)) errors.push(`the item has a ${net.name} post already`);
    const items = new Set(existing.filter((e) => e.kind === 'news' && e.written && weekOf(e.written) === weekOf(today)).map((e) => e.item));
    if (!items.has(p.item) && items.size >= maxNews) errors.push(`this week's news posts are about ${items.size} item(s) already, the most a week takes (${maxNews})`);
  }

  if (claims.length && text.trim()) {
    const first = text.trim().split(/\n\s*\n/)[0];
    if (!says(first, claims[0].text)) errors.push(`the post does not lead with its finding: its first paragraph says nothing of "${claims[0].text.slice(0, 60)}"`);
  }
  const site = siteUrl ? normUrl(siteUrl) : null;
  for (const l of linksIn(text)) {
    const u = normUrl(l);
    if (!allowedLinks.some((a) => normUrl(a) === u) && !(site && (u === site || u.startsWith(`${site}/`)))) errors.push(`the post links to ${l}: a post links only to its page, the item's official page or the site`);
  }
  const bare = text.replace(URLS, ' ');
  errors.push(...checkPage(bare, { claims }, { what: 'the post', of: p.kind === 'article' ? 'brief' : 'post' }));
  const tags = hashtagsIn(text);
  if (tags.length > maxTags) errors.push(`the post holds ${tags.length} hashtags; a post takes ${maxTags} at most`);
  const len = postLength(text, p.network);
  if (len > net.maxChars) errors.push(`the post is ${len} characters as ${net.name} counts them; it takes at most ${net.maxChars}`);
  const thisWeek = existing.filter((e) => e.written && weekOf(e.written) === weekOf(today)).length;
  if (thisWeek >= maxPerWeek) errors.push(`${thisWeek} post draft(s) were written this week, the most a week takes (${maxPerWeek})`);
  return errors;
}

/** The draft as it is kept: the article's claims with their bases, its version and link. */
export function postRecord(p, { brief = null, live = null, item = null, today, slug }) {
  const out = { slug, ...p, written: today, status: 'drafted' };
  if (p.kind === 'article') {
    const own = articleClaims(brief);
    out.claims = p.claims.map((c) => own.find((o) => norm(o.text) === norm(typeof c === 'string' ? c : c.text)));
    out.version = versionOf(brief);
    out.route = brief.route;
    out.link = live;
  } else {
    out.itemTitle = item.title;
    out.itemUrl = item.url;
    out.week = item.week;
  }
  return out;
}

/** The scheduler's name as the owner reads it. */
const schedulerName = (p) => SCHEDULERS[p.scheduler?.name]?.label ?? p.scheduler?.name ?? 'the scheduler';

/** Where a draft stands, in words. */
export function statusLine(p) {
  if (p.status === 'posted') return `posted ${p.posted.on} ${p.posted.url ? `at ${p.posted.url}` : `through ${schedulerName(p)}`}`;
  if (p.status === 'dropped') return `dropped ${p.dropped.on}: ${p.dropped.why}`;
  if (p.status === 'in-scheduler') {
    const sc = p.scheduler;
    const where = `in ${schedulerName(p)} since ${sc.sent}`;
    if (sc.state === 'error') return `${where}, where it failed: ${sc.error}`;
    if (sc.state === 'scheduled' || sc.state === 'sending') return `${where}, scheduled there`;
    if (sc.state === 'needs_approval') return `${where}, waiting for approval there`;
    return `${where} as a draft: schedule it there`;
  }
  if (p.scheduler?.gone) return `not posted yet (removed from ${schedulerName(p)} ${p.scheduler.gone})`;
  return 'not posted yet';
}

/** The copy the owner reads: what to post, on which profile, and what it rests on. */
export function formatPost(p, profile = null) {
  const net = SOCIAL_NETWORKS[p.network]?.name ?? p.network;
  const about = p.kind === 'article' ? `the page ${p.route}` : `"${p.itemTitle}"`;
  const L = [`# ${net} post about ${about}`, '', `Draft written ${p.written}, ${statusLine(p)}. Language: ${p.language}. ${postLength(p.text, p.network)} of ${SOCIAL_NETWORKS[p.network]?.maxChars ?? '?'} characters.`, ''];
  if (profile) L.push(`- Post it from: ${profile}`);
  if (p.kind === 'article') L.push(`- The page: ${p.link}`);
  else L.push(`- The item: ${p.itemUrl}`);
  L.push('', '## The text to post', '', p.text.trim(), '');
  if (p.linkInComment) L.push('## The first comment', '', p.link, '', ...(p.status === 'in-scheduler' ? [`${schedulerName(p)} holds the text alone: add this comment yourself once the post is up.`, ''] : []));
  L.push('## What it rests on', '', ...p.claims.map((c, i) => `- ${i === 0 ? '(the finding) ' : ''}${c.text} ${basisText(c)}`), '');
  if (p.mustNot?.length) L.push('## What it must not say', '', ...p.mustNot.map((c) => `- ${c.text} ${basisText(c)}`), '');
  return L.join('\n');
}
