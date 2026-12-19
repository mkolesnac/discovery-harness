/**
 * A tuning brief (part 5): one fix to a page already on the site, kept in the site's
 * repository (`discovery/tuning/<slug>.md`), written by `discovery-harness tune write`
 * alone. The plugin never makes the change: whoever builds the site does, from the
 * brief, after the owner merges its branch. Its form:
 *
 *   # Tune /features/word-counts: a new title and description
 *
 *   Tuning brief for a page of Wordbill's site, written 2026-12-17. Language: en.
 *
 *   - Page: /features/word-counts
 *   - Kind: title
 *
 *   ## Why
 *   - <a line of the week's evidence, as `tune` measured it>
 *   ## Searches it shows for
 *   - word count invoice — 640 shown, 30 clicks, place 5.1
 *   ## Now
 *   - Title: …
 *   - Description: …
 *   ## Change to
 *   - Title: …
 *   - Description: …
 *   ## What the words rest on
 *   - <claim> [fact: What it does]
 *   - <claim> [page: read 2026-12-17]
 *
 * A `links` brief has „Links to add" (`- On <from>, link "<words>" to <to>. Why: …`) in
 * place of „Now" … „What the words rest on"; a `retire` brief „Redirect" (`- To: <route>`,
 * `- Why: …`); a `refresh` brief „Refresh" (`- Brief: <slug>`); an `update` brief
 * „Edits", each a change to what the page says, on its basis:
 *
 *   1. Replace "<the page's words now>" with: <the new words> [fact: What it does]
 *   2. After "<the page's words>", add: <the new words> [change: 5d6e7f8, 2026-12-14]
 *      Why: <in plain words>
 *
 * An update is how a page the site has keeps up with the product (a feature changed, a
 * new one belongs on it) and takes an answer that would otherwise be a new page. The
 * „Why" lines are the tool's own, copied from the week's evidence, so every number in
 * a brief was measured. The rules are `checkTuning`.
 */
import { basisText, claimOf, claimProblems, hasQuote, hasRating, numbersIn, slugOf, SUPERLATIVE } from './brief.mjs';
import { DEFAULTS, TUNING_KINDS } from './defaults.mjs';
import { weekOf } from './weeks.mjs';

/** A page's slug for a tuning brief: `home` for the homepage, else the route's last part. */
export const pageSlug = (route) => (!route || route === '/' ? 'home' : slugOf(route));

/** A tuning brief's slug: the page's and the day it was written, `word-counts-2026-12-17`; an update's `word-counts-update-2026-12-17`, so it may go beside another fix. */
export const tuningSlug = (route, written, kind = null) => `${pageSlug(route)}-${kind === 'update' ? 'update-' : ''}${written}`;

const HEADINGS = {
  title: 'a new title and description',
  links: 'links to add',
  retire: 'retire it with a redirect',
  refresh: 'refresh it from its brief',
  update: 'update what it says',
};

/** A tuning kind's heading, in plain words. */
export const tuningHeading = (kind) => HEADINGS[kind];

const quoteOf = (t) => String(t ?? '').replace(/\s+/g, ' ').trim().replace(/"/g, '\u201d');
const EDIT = /^(\d+)\.\s+(?:Replace "(.+?)" with|After "(.+?)", add):\s+(.+?)\s+\[(fact|source|change):\s*(.+?)\]\s*$/;

const basis = (c) => (c.fact ? `[fact: ${c.fact}]` : `[page: read ${c.page}]`);

/**
 * The brief's text. `t` is what `tune write` took ({ route, kind, title, description,
 * claims, links, redirect, brief }); `pick` the week's evidence for that page and kind
 * ({ why: [lines], searches, now: { title, description } }).
 */
export function formatTuning(t, { product, written, language, pick }) {
  const L = [`# Tune ${t.route}: ${HEADINGS[t.kind]}`, '', `Tuning brief for a page of ${product}'s site, written ${written}. Language: ${language}.`, '', `- Page: ${t.route}`, `- Kind: ${t.kind}`, ''];
  L.push('## Why', '', ...pick.why.map((w) => `- ${w}`), '');
  if (pick.searches?.length) L.push('## Searches it shows for', '', ...pick.searches.map((s) => `- ${s.query} — ${s.impressions} shown, ${s.clicks} clicks, place ${s.position}`), '');
  if (t.kind === 'title') {
    L.push('## Now', '', `- Title: ${pick.now?.title ?? 'none'}`, `- Description: ${pick.now?.description ?? 'none'}`, '');
    L.push('## Change to', '', `- Title: ${t.title.trim()}`, `- Description: ${t.description.trim()}`, '');
    L.push('## What the words rest on', '', ...t.claims.map((c) => `- ${c.text.trim()} ${basis(c)}`), '');
  } else if (t.kind === 'links') {
    L.push('## Links to add', '', ...t.links.map((k) => `- On ${k.from}, link "${k.text.trim()}" to ${k.to}. Why: ${k.why.trim()}`), '');
  } else if (t.kind === 'retire') {
    L.push('## Redirect', '', `- To: ${t.redirect.to}`, `- Why: ${t.redirect.why.trim()}`, `- How: a permanent redirect (301) from ${t.route} to ${t.redirect.to}; ${t.route} leaves the sitemap, and the site's own links to it point to ${t.redirect.to}.`, '');
  } else if (t.kind === 'refresh') {
    L.push('## Refresh', '', `- Brief: ${t.brief}`, `- How: the page's brief is written again from the product record as it stands, and its text drafted again from that brief.`, '');
  } else if (t.kind === 'update') {
    L.push('## Edits', '');
    t.edits.forEach((e, i) => {
      const head = e.now ? `Replace "${quoteOf(e.now)}" with` : `After "${quoteOf(e.after)}", add`;
      L.push(`${i + 1}. ${head}: ${e.to.replace(/\s+/g, ' ').trim()} ${basisText(e)}`, `   Why: ${e.why.replace(/\s+/g, ' ').trim()}`);
    });
    L.push('', `- How: the page keeps its place, its design and the rest of its words; whoever builds the site makes these edits in the page's own voice, adding nothing they do not say.`, '');
  }
  return L.join('\n');
}

/** The brief parsed back: { route, kind, written, language, why, title, description, links, redirect, brief }. */
export function parseTuning(text) {
  const field = (name) => new RegExp(`^- ${name}:\\s*(.+)$`, 'm').exec(text)?.[1]?.trim() ?? null;
  const section = (h) => {
    const at = text.indexOf(`\n## ${h}\n`);
    if (at < 0) return '';
    const rest = text.slice(at + h.length + 5);
    const end = rest.indexOf('\n## ');
    return end < 0 ? rest : rest.slice(0, end);
  };
  const change = section('Change to');
  return {
    route: field('Page'),
    kind: field('Kind'),
    written: /written (\d{4}-\d{2}-\d{2})/.exec(text)?.[1] ?? null,
    language: /Language: ([a-z]{2})\./.exec(text)?.[1] ?? null,
    why: [...section('Why').matchAll(/^- (.+)$/gm)].map((m) => m[1]),
    title: /^- Title: (.+)$/m.exec(change)?.[1] ?? null,
    description: /^- Description: (.+)$/m.exec(change)?.[1] ?? null,
    links: [...section('Links to add').matchAll(/^- On (\S+), link "(.+?)" to (\S+)\. Why: (.+)$/gm)].map((m) => ({ from: m[1], text: m[2], to: m[3], why: m[4] })),
    redirect: /^- To: (\S+)$/m.test(section('Redirect')) ? { to: /^- To: (\S+)$/m.exec(section('Redirect'))[1], why: /^- Why: (.+)$/m.exec(section('Redirect'))?.[1] ?? '' } : null,
    brief: /^- Brief: (\S+)$/m.exec(section('Refresh'))?.[1] ?? null,
    edits: section('Edits')
      .split('\n')
      .reduce((out, line) => {
        const m = EDIT.exec(line.trim());
        if (m) out.push({ ...claimOf(m[4], m[5], m[6]), to: m[4], now: m[2] ?? null, after: m[3] ?? null, why: '' });
        else if (/^Why:\s+/.test(line.trim()) && out.length) out.at(-1).why = line.trim().replace(/^Why:\s+/, '');
        return out;
      }, [])
      .map(({ text, ...e }) => e),
  };
}

/** The words of a search a title must hold: those of four letters or more. */
export const searchWords = (query) => (query || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 4);

/** Whether a title holds a word, or a word that starts as it does (counts for count, invoices for invoice). */
export function holdsWord(title, word) {
  const stem = word.slice(0, Math.max(4, word.length - 2));
  return title
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .some((w) => w.startsWith(stem));
}

/** A text with its spaces and quotation marks made plain and its case lowered, to find one in another. */
export const squash = (t) => String(t ?? '').replace(/[\u201c\u201d\u201e\u00ab\u00bb]/g, '"').replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();

const days = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

/**
 * A tuning brief's problems, one line each: empty when it may be written. `ctx` = {
 * factSections, product, pick (this week's evidence for the page and kind, or null),
 * page (the page as `tune` read it: title, h1, description, links), pages (route →
 * page), briefs (slug → page brief), tunings (the tuning briefs already written),
 * retiring (the routes other briefs retire), today, limits }.
 */
export function checkTuning(t, ctx) {
  const lim = { ...DEFAULTS, ...(ctx.limits || {}) };
  const errors = [];
  if (!TUNING_KINDS.includes(t.kind)) return [`the kind "${t.kind}" is none of ${TUNING_KINDS.join(', ')}`];
  if (!ctx.pick) errors.push(`${t.route} was not picked for "${t.kind}" this week: \`tune save\` picks it from the week's evidence first`);
  const written = ctx.tunings.filter((x) => x.written && weekOf(x.written) === weekOf(ctx.today));
  if (written.length >= lim.maxTuningPerWeek) errors.push(`${written.length} tuning brief(s) were written this week, the most a week takes (${lim.maxTuningPerWeek})`);
  // An update keeps a page true: it never waits for an earlier fix to be judged.
  const before = t.kind === 'update' ? null : ctx.tunings.filter((x) => x.route === t.route && days(x.written, ctx.today) < lim.tuneRepeatWeeks * 7).sort((a, b) => b.written.localeCompare(a.written))[0];
  if (before) errors.push(`${t.route} was tuned on ${before.written}; a page is tuned once in ${lim.tuneRepeatWeeks} weeks, so the change can be judged first`);

  if (t.kind === 'title') {
    const title = (t.title || '').trim();
    const desc = (t.description || '').trim();
    if (!title) errors.push('the brief has no new title');
    if (!desc) errors.push('the brief has no new description');
    if (title.length > lim.titleMaxChars) errors.push(`the title is ${title.length} characters; Google shows about ${lim.titleMaxChars}`);
    if (desc.length > lim.descriptionMaxChars) errors.push(`the description is ${desc.length} characters; Google shows about ${lim.descriptionMaxChars}`);
    const now = ctx.pick?.now ?? {};
    if (title && title === now.title && desc === now.description) errors.push('the title and description are the ones the page has now');
    const top = ctx.pick?.searches?.[0]?.query;
    if (top && title) for (const w of searchWords(top)) if (!holdsWord(title, w)) errors.push(`the title does not hold "${w}", a word of "${top}", the search the page shows for most`);
    if (!t.claims?.length) errors.push('"What the words rest on" holds no claim: the title says what the page and the product record say, nothing more');
    const pageText = [ctx.page?.title, ctx.page?.h1, ctx.page?.description].filter(Boolean).join('\n');
    for (const c of t.claims || []) {
      if (c.page) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(c.page)) errors.push(`claim "${c.text.slice(0, 50)}": a page basis gives the day the page was read`);
        for (const n of numbersIn(c.text)) if (!numbersIn(pageText).includes(n)) errors.push(`claim "${c.text.slice(0, 50)}": ${n} is not on the page as served`);
      } else errors.push(...claimProblems('claim', c, ctx.factSections));
    }
    const said = `${title}\n${desc}`;
    const claims = (t.claims || []).map((c) => c.text).join('\n');
    for (const n of numbersIn(said)) if (!numbersIn(claims).includes(n)) errors.push(`the title or description states ${n}, which no claim holds`);
    if (hasRating(said) || hasQuote(said)) errors.push('a title or description states no rating and quotes no one');
    for (const m of said.matchAll(SUPERLATIVE)) if (!claims.toLowerCase().includes(m[0].toLowerCase())) errors.push(`the title or description says "${m[0]}", which no claim says`);
  }

  if (t.kind === 'links') {
    if (!t.links?.length) errors.push('the brief adds no link');
    if ((t.links?.length ?? 0) > lim.maxLinksPerBrief) errors.push(`the brief adds ${t.links.length} links; one brief adds ${lim.maxLinksPerBrief} at most, so a page does not fill with links`);
    for (const [i, k] of (t.links || []).entries()) {
      const at = `link ${i + 1}`;
      const from = ctx.pages.get(k.from);
      const to = ctx.pages.get(k.to);
      if (!from) errors.push(`${at}: ${k.from} is not a page of the site`);
      if (!to) errors.push(`${at}: ${k.to} is not a page of the site`);
      if (k.from === k.to) errors.push(`${at}: a page does not link to itself`);
      if (k.from !== t.route && k.to !== t.route) errors.push(`${at}: it neither starts nor ends at ${t.route}, the page the brief tunes`);
      if (from?.links?.includes(k.to)) errors.push(`${at}: ${k.from} links to ${k.to} already`);
      const words = (k.text || '').trim();
      if (!words || words.length > 80) errors.push(`${at}: the link's words are 1 to 80 characters`);
      const target = [to?.title, to?.h1].filter(Boolean).join('\n');
      for (const n of numbersIn(words)) if (!numbersIn(target).includes(n)) errors.push(`${at}: the link's words state ${n}, which ${k.to}'s title and heading do not`);
      if (!(k.why || '').trim()) errors.push(`${at}: it says not why`);
      else if (/\d/.test(k.why)) errors.push(`${at}: its why states a number; the brief's numbers are the evidence's`);
    }
  }

  if (t.kind === 'retire') {
    if (t.route === '/') errors.push('the homepage is never retired');
    const to = t.redirect?.to;
    if (!to) errors.push('the brief names no page to redirect to');
    else {
      if (to === t.route) errors.push('a page does not redirect to itself');
      if (!ctx.pages.get(to)) errors.push(`${to} is not a page of the site`);
      if (ctx.retiring?.has(to)) errors.push(`${to} is being retired itself`);
    }
    if (!(t.redirect?.why || '').trim()) errors.push('the brief says not why its page goes to that one');
    else if (/\d/.test(t.redirect.why)) errors.push("the redirect's why states a number; the brief's numbers are the evidence's");
  }

  if (t.kind === 'update') {
    const page = ctx.pageText ? squash(ctx.pageText) : null;
    if (!ctx.pages.get(t.route)) errors.push(`${t.route} is not a page of the site`);
    if (page === null) errors.push(`${t.route} could not be read today: an update quotes the page's own words`);
    if (!t.edits?.length) errors.push('the brief holds no edit');
    if ((t.edits?.length ?? 0) > lim.maxEditsPerUpdate) errors.push(`the brief holds ${t.edits.length} edits; one update holds ${lim.maxEditsPerUpdate} at most, and more is a page to rewrite from a brief`);
    for (const [i, e] of (t.edits || []).entries()) {
      const at = `edit ${i + 1}`;
      const to = String(e.to ?? '').trim();
      if (!to) errors.push(`${at}: it says no new words`);
      if (!!e.now === !!e.after) errors.push(`${at}: it either replaces the page's words ("now") or adds after them ("after")`);
      const anchor = e.now ?? e.after;
      if (anchor && page !== null && !page.includes(squash(anchor))) errors.push(`${at}: "${anchor.slice(0, 60)}" is not on ${t.route} as it reads today`);
      if (e.now && squash(e.now) === squash(to)) errors.push(`${at}: the new words are the ones the page has`);
      if (!String(e.why ?? '').trim()) errors.push(`${at}: it says not why`);
      if (to) errors.push(...claimProblems('claim', { ...e, text: to }, ctx.factSections, ctx.commits ?? null).map((x) => `${at}: ${x}`));
      if (to && !e.source) for (const m of to.matchAll(SUPERLATIVE)) errors.push(`${at}: it says "${m[0]}", which only a sourced line may say`);
    }
  }

  if (t.kind === 'refresh') {
    if (!t.brief) errors.push('the brief names no page brief to refresh');
    else if (!ctx.briefs.get(t.brief)) errors.push(`there is no page brief ${t.brief}`);
    else if (ctx.briefs.get(t.brief).route !== t.route) errors.push(`the page brief ${t.brief} is for ${ctx.briefs.get(t.brief).route}, not ${t.route}`);
  }
  return errors;
}
