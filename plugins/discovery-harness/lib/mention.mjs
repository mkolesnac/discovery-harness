/**
 * A mention draft (part 3): text for the owner to post on another site, where AI
 * assistants cite a page when they answer a buyer question without naming the product.
 * Written by `discovery-harness mention write` alone, kept outside git under
 * `<state>/mentions/<slug>.json` with a readable copy beside it (`<slug>.md`). The
 * plugin never posts it: the owner does, then says where.
 *
 * Its kinds:
 *
 *   listing         the product's entry on a directory or review site: named fields
 *   reply           a reply in a forum or Q&A thread: answers the question first, says
 *                   the poster makes the product
 *   pitch           a short note to the author of an article that lists tools
 *   review-request  a neutral note the owner sends their own customers, asking for an
 *                   honest review on a review site that lists the product; it offers
 *                   nothing for it
 *   correction      a note to the site whose page an assistant cites for a wrong claim
 *                   about the product (`facts` found it): the sentence that is wrong,
 *                   word for word ("wrong"), the right fact, and where the product's
 *                   own site says it; it says that the sender makes the product and
 *                   offers nothing for the change
 *
 * Its JSON (`mention write`'s stdin):
 *
 *   { "kind", "place": { "url", "title"? }, "questionIds": ["q02"], "evidence": "<one
 *     line>", "language": "en", "rules": { "url", "read": "YYYY-MM-DD", "says": "<what
 *     the place's rules say of makers posting>" }, "claims": [<claim>], "mustNot":
 *     [<claim>], "disclosure": "I make Wordbill.", "text": "<the draft>", "fields":
 *     [{ "name", "text" }], "incentive": "none" }
 *
 * A claim is { "text", "fact": "<a section of the product record>" } or { "text",
 * "source": { "url", "read" } }, as in a page brief. `checkMention` holds a draft to the
 * plugin's rules; `formatMention` is the copy the owner reads.
 */
import { MENTION_KINDS } from './defaults.mjs';
import { checkPage, claimProblems, slugOf } from './brief.mjs';
import { weekOf, addDays } from './weeks.mjs';

const KIND_LABEL = { listing: 'Listing', reply: 'Reply', pitch: 'Note to the author', 'review-request': 'Review request to customers', correction: 'Correction request' };
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const URL_RE = /^https?:\/\/[^\s/]+/;

/** Kinds that must read the place's rules before drafting. */
const NEEDS_RULES = ['listing', 'reply', 'review-request'];
/** Kinds that must say the poster makes the product. */
const NEEDS_DISCLOSURE = ['reply', 'pitch', 'correction'];

/** English words that offer something for a review, or ask for a good one. */
const INCENTIVE = /\b(discount|coupon|voucher|gift card|free months?|reward|in exchange|in return)\b/i;
const SENTIMENT = /\b(positive|5[- ]stars?|five[- ]stars?|good review|great review)\b/i;

/** A site's domain: its host in lowercase, without www. */
export function domainOf(url) {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return null;
  }
}

/** Whether `domain` is `site` or one of its subdomains. */
export const onSite = (domain, site) => !!domain && (domain === site || domain.endsWith(`.${site}`));

/**
 * A place's key: its address without scheme, www, fragment, tracking parameters or a
 * trailing slash, so one page cited in several forms counts once.
 */
export function placeKey(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  for (const k of [...u.searchParams.keys()]) if (/^(utm_|ref$|fbclid$|gclid$)/.test(k)) u.searchParams.delete(k);
  const q = u.searchParams.toString();
  return `${u.hostname.toLowerCase().replace(/^www\./, '')}${u.pathname.replace(/\/+$/, '')}${q ? `?${q}` : ''}`;
}

/** The draft's body: the text, or a listing's fields. */
export function bodyOf(m) {
  if (m.kind === 'listing' && m.fields?.length) return m.fields.map((f) => `${f.name}\n\n${f.text}`).join('\n\n');
  return m.text ?? '';
}

/** A slug for a new draft, unique among `taken`. */
export function mentionSlug(m, taken = []) {
  const domain = domainOf(m.place?.url) ?? 'site';
  const site = domain.split('.').slice(-2, -1)[0] || domain;
  const path = (() => {
    try {
      return new URL(m.place.url).pathname;
    } catch {
      return '';
    }
  })();
  const base = [m.kind, site, path.replace(/\/+$/, '') ? slugOf(path) : null].filter(Boolean).join('-').slice(0, 70);
  let slug = base;
  for (let i = 2; taken.includes(slug); i++) slug = `${base}-${i}`;
  return slug;
}

const nameIn = (text, names) => names.some((n) => n && text.toLowerCase().includes(n.toLowerCase()));

/**
 * The draft's problems, one line each: empty when it may be written. `existing` is
 * every draft already written (with `written`, `kind`, `place.url`, `status`),
 * `skipped` the place keys the run set aside, `corrections` the pages the fact check's
 * findings send a correction to.
 */
export function checkMention(m, { factSections, names, today, existing = [], skipped = [], maxPerWeek, siteDays, maxChars = {}, corrections = [] }) {
  const errors = [];
  if (!MENTION_KINDS.includes(m.kind)) return [`the kind "${m.kind ?? ''}" is none of ${MENTION_KINDS.join(', ')}`];
  if (!m.place?.url || !URL_RE.test(m.place.url)) errors.push('the place has no address');
  if (!m.evidence?.trim()) errors.push('no evidence: say which answers cite the place');
  if (!/^[a-z]{2}$/.test(m.language ?? '')) errors.push('no language (two letters, such as en)');
  if (NEEDS_RULES.includes(m.kind)) {
    const r = m.rules;
    if (!r?.url || !URL_RE.test(r.url)) errors.push(`a ${m.kind} needs the place's rules read first: their address`);
    if (!r?.read || !DATE.test(r.read)) errors.push(`a ${m.kind} needs the date its place's rules were read`);
    if (!r?.says?.trim()) errors.push(`a ${m.kind} needs what the place's rules say of makers posting`);
  }
  if (!m.claims?.length) errors.push('the draft rests on no claim');
  for (const c of m.claims || []) errors.push(...claimProblems('claim', c, factSections));
  for (const c of m.mustNot || []) errors.push(...claimProblems('must not', c, factSections));

  const body = bodyOf(m);
  if (m.kind === 'listing') {
    if (!m.fields?.length) errors.push("a listing needs its fields, each with a name and a text, as the site's form asks");
    for (const [i, f] of (m.fields || []).entries()) if (!f.name?.trim() || !f.text?.trim()) errors.push(`field ${i + 1} needs a name and a text`);
  } else if (!body.trim()) errors.push('the draft has no text');
  // A correction quotes the wrong sentence: its words and numbers are the other site's, quoted, never claimed.
  const quoted = m.kind === 'correction' && m.wrong?.trim() ? [{ text: m.wrong.trim() }] : [];
  errors.push(...checkPage(body, { claims: [...(m.claims || []), ...quoted] }, { what: 'the draft', of: 'draft' }));

  if (NEEDS_DISCLOSURE.includes(m.kind)) {
    if (!m.disclosure?.trim()) errors.push(`a ${m.kind} says that the poster makes the product: give it as "disclosure"`);
    else {
      if (!body.includes(m.disclosure.trim())) errors.push('the text does not hold the disclosure as given');
      if (!nameIn(m.disclosure, names)) errors.push('the disclosure does not name the product');
    }
  }
  if (m.kind === 'reply') {
    const first = body.trim().split(/\n\s*\n/)[0] ?? '';
    if (nameIn(first, names)) errors.push("a reply answers the question first: its first paragraph does not name the product");
  }
  if (m.kind === 'correction') {
    if (!m.wrong?.trim()) errors.push('a correction quotes the sentence of the page that is wrong, word for word ("wrong")');
    else if (!body.includes(m.wrong.trim())) errors.push('the text does not quote the wrong sentence as given');
    if (!(m.claims || []).some((c) => c.fact)) errors.push('a correction gives the right fact from the product record');
    if (INCENTIVE.test(body)) errors.push('a correction offers nothing for the change');
    if (m.place?.url && !corrections.some((u) => placeKey(u) === placeKey(m.place.url))) errors.push(`no finding of the fact check sends a correction to ${m.place.url}: \`facts save\` finds the wrong claims and the pages they come from first`);
  }
  if (m.kind === 'review-request') {
    if (m.incentive !== 'none') errors.push('a review request offers nothing for the review: set "incentive": "none"');
    if (INCENTIVE.test(body)) errors.push('the request offers something for the review');
    if (SENTIMENT.test(body)) errors.push('the request asks for a good review; it may ask only for an honest one');
  }
  const cap = maxChars[m.kind];
  if (cap && body.length > cap) errors.push(`the text is ${body.length} characters; a ${m.kind} takes at most ${cap}`);

  const key = m.place?.url ? placeKey(m.place.url) : null;
  const domain = domainOf(m.place?.url);
  if (key && skipped.includes(key)) errors.push('the place was set aside: its rules do not allow this');
  if (key && existing.some((e) => e.kind === m.kind && placeKey(e.place.url) === key)) errors.push(`this place has a ${m.kind} draft already`);
  if (domain && siteDays && m.kind !== 'review-request') {
    const since = addDays(today, -siteDays);
    const recent = existing.find((e) => e.kind !== 'review-request' && onSite(domainOf(e.place.url), domain.split('.').slice(-2).join('.')) && e.written >= since);
    if (recent) errors.push(`a draft for ${domain} was written ${recent.written}; one site takes one draft in ${siteDays} days`);
  }
  const thisWeek = existing.filter((e) => e.written && weekOf(e.written) === weekOf(today)).length;
  if (maxPerWeek !== undefined && thisWeek >= maxPerWeek) errors.push(`${thisWeek} draft(s) were written this week, the most a week takes (${maxPerWeek})`);
  return errors;
}

const basisText = (c) => (c.fact ? `[fact: ${c.fact}]` : `[source: ${c.source.url}, read ${c.source.read}]`);

/** Where a draft stands, in words. */
export function statusLine(m) {
  if (m.status === 'posted') return `posted ${m.posted.on} at ${m.posted.url}`;
  if (m.status === 'dropped') return `dropped ${m.dropped.on}: ${m.dropped.why}`;
  return 'not posted yet';
}

/** The copy the owner reads: what to post, where, and what it rests on. */
export function formatMention(m) {
  const L = [`# ${KIND_LABEL[m.kind]}: ${m.place.title || placeKey(m.place.url)}`, '', `Draft written ${m.written}, ${statusLine(m)}. Language: ${m.language}.`, ''];
  L.push(`- Place: ${m.place.url}`, `- Why: ${m.evidence}`);
  if (m.questionIds?.length) L.push(`- Questions: ${m.questionIds.join(', ')}`);
  if (m.rules) L.push(`- Its rules: ${m.rules.says} (${m.rules.url}, read ${m.rules.read})`);
  if (m.wrong) L.push(`- What it says wrongly: "${m.wrong}"`);
  L.push('', m.kind === 'review-request' ? '## The note to send your customers' : m.kind === 'listing' ? '## The fields to fill' : m.kind === 'correction' ? '## The note to send the site' : '## The text to post', '');
  if (m.kind === 'listing') for (const f of m.fields) L.push(`**${f.name}**`, '', f.text, '');
  else L.push(m.text.trim(), '');
  L.push('## What it rests on', '', ...m.claims.map((c) => `- ${c.text} ${basisText(c)}`), '');
  if (m.mustNot?.length) L.push('## What it must not say', '', ...m.mustNot.map((c) => `- ${c.text} ${basisText(c)}`), '');
  return L.join('\n');
}
