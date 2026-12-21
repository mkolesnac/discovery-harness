/**
 * Whether the crawlers behind AI search may read the site, and whether a page's words
 * are there before any JavaScript runs. Pure: `index-status` fetches robots.txt and the
 * pages, and writes what this finds to <history>/<week>/access.json.
 *
 * robots.txt is read as its standard (RFC 9309) reads it: a crawler obeys only the
 * group, or groups, that name it, and `User-agent: *` only where none does; within a
 * group the longest matching rule wins, and an `Allow` wins a tie. `*` matches any run
 * of characters and a closing `$` the end of the path.
 *
 * The crawlers are three kinds (`CRAWLERS` in lib/defaults.mjs): `search` (they build
 * the index AI answers draw from), `user` (they fetch a page when a person asks an
 * assistant) and `training` (they gather text to train models). A search or user
 * crawler barred from a page that matters is a warning; a training crawler is only
 * listed, because barring it is the owner's choice and leaves the site in AI search.
 *
 * A group may also state what the site's owner allows its pages to be used for, in a
 * `Content-Signal` line (contentsignals.org): `search` (shown in search results),
 * `ai-input` (used to build an AI answer) and `ai-train` (used to train a model), each
 * `yes` or `no`. A signal is a stated wish, not a block, and applies to the whole site
 * for the crawlers of its group; a line before any group applies to every crawler.
 * `search=no` or `ai-input=no` for a search or user crawler is a warning; `ai-train=no`
 * is only listed, as barring a training crawler is.
 *
 * A page written from a brief is also read for what the brief asked whoever builds the
 * site to give it: the brief's title in its <title>, and the Article structured data
 * (schema.org JSON-LD) with the brief's author and both dates. A rebuild of the site
 * can drop them without anyone seeing it; the weekly read does.
 */
import { says } from './brief.mjs';
import { textOf } from './sitePages.mjs';

/** A `Content-Signal` line's value as { signal: 'yes' | 'no' }, unknown values left out. */
export function parseSignals(value) {
  const out = {};
  for (const part of String(value ?? '').split(',')) {
    const m = /^\s*([a-z][a-z-]*)\s*=\s*(yes|no)\s*$/i.exec(part);
    if (m) out[m[1].toLowerCase()] = m[2].toLowerCase();
  }
  return out;
}

/**
 * robots.txt as groups: [{ agents: [lowercase tokens], rules: [{ allow, path }], signals }].
 * The array's `signals` are the Content-Signal lines before any group.
 */
export function parseRobots(text) {
  const groups = [];
  groups.signals = {};
  let cur = null;
  let lastWasAgent = false;
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim();
    const m = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(line);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const value = m[2].trim();
    if (key === 'user-agent') {
      if (!cur || !lastWasAgent) groups.push((cur = { agents: [], rules: [], signals: {} }));
      cur.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else if (key === 'allow' || key === 'disallow') {
      lastWasAgent = false;
      if (!cur) continue;
      // An empty Disallow allows everything: it is no rule.
      if (value === '' && key === 'disallow') continue;
      cur.rules.push({ allow: key === 'allow', path: value });
    } else {
      lastWasAgent = false;
      if (key === 'content-signal') Object.assign(cur ? cur.signals : groups.signals, parseSignals(value));
    }
  }
  return groups;
}

/**
 * The rules a crawler obeys: every group that names its token, else the `*` groups, else
 * none; and the signals it is given, those before any group under its groups' own.
 */
export function rulesFor(groups, token) {
  const t = token.toLowerCase();
  const own = groups.filter((g) => g.agents.includes(t));
  const chosen = own.length ? own : groups.filter((g) => g.agents.includes('*'));
  const signals = Object.assign({}, groups.signals || {}, ...chosen.map((g) => g.signals || {}));
  return { rules: chosen.flatMap((g) => g.rules), own: own.length > 0, signals };
}

function patternOf(path) {
  const end = path.endsWith('$');
  const body = (end ? path.slice(0, -1) : path).replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp(`^${body}${end ? '$' : ''}`);
}

/** Whether rules allow a path: the longest matching rule wins, Allow on a tie; no rule, allowed. */
export function allows(rules, path) {
  let best = null;
  for (const r of rules) {
    if (!patternOf(r.path).test(path)) continue;
    const len = r.path.length;
    if (!best || len > best.len || (len === best.len && r.allow && !best.allow)) best = { len, allow: r.allow, path: r.path };
  }
  return best ? { allowed: best.allow, rule: best.path } : { allowed: true, rule: null };
}

/**
 * Each crawler's access to the routes that matter: [{ token, kind, maker, own (a group
 * names it), barred: [{ route, rule }], signals }]. With no robots.txt every crawler may
 * read all, and no signal is given.
 */
export function crawlerAccess(robotsText, routes, crawlers) {
  const groups = parseRobots(robotsText);
  return crawlers.map((c) => {
    const { rules, own, signals } = rulesFor(groups, c.token);
    const barred = routes.map((route) => ({ route, ...allows(rules, route) })).filter((x) => !x.allowed).map(({ route, rule }) => ({ route, rule }));
    return { token: c.token, kind: c.kind, maker: c.maker, own, barred, signals };
  });
}

const ARTICLE_TYPES = ['article', 'blogposting', 'newsarticle', 'techarticle', 'report', 'scholarlyarticle'];

/** Every JSON-LD node of a page: each block parsed (one that does not parse is skipped), arrays and @graph opened. */
export function jsonLdNodes(html) {
  const out = [];
  const walk = (n) => {
    if (Array.isArray(n)) n.forEach(walk);
    else if (n && typeof n === 'object') {
      out.push(n);
      if (n['@graph']) walk(n['@graph']);
    }
  };
  for (const m of String(html ?? '').matchAll(/<script\b[^>]*type=["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      walk(JSON.parse(m[1].trim().replace(/^<!--|-->$/g, '')));
    } catch {
      // a block that does not parse holds nothing a search engine reads either
    }
  }
  return out;
}

const typesOf = (n) => [].concat(n?.['@type'] ?? []).map((t) => String(t).replace(/^.*[/#:]/, '').toLowerCase());
const nameOf = (a, nodes) => {
  if (typeof a === 'string') return a;
  if (a?.name) return String(a.name);
  const ref = a?.['@id'] && nodes.find((n) => n['@id'] === a['@id']);
  return ref?.name ? String(ref.name) : null;
};
const plain = (t) => String(t ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** The page's Article node in plain fields, { headline, datePublished, dateModified, authors: [names] }, or null. */
export function articleOf(html) {
  const nodes = jsonLdNodes(html);
  const a = nodes.find((n) => typesOf(n).some((t) => ARTICLE_TYPES.includes(t)));
  if (!a) return null;
  return {
    headline: a.headline ? String(a.headline) : null,
    datePublished: a.datePublished ? String(a.datePublished) : null,
    dateModified: a.dateModified ? String(a.dateModified) : null,
    authors: [].concat(a.author ?? []).map((x) => nameOf(x, nodes)).filter(Boolean),
  };
}

/** The page's canonical address, resolved against its own, or null. */
export function canonicalOf(html, url) {
  const tag = [...String(html ?? '').matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]).find((t) => /\brel=["']?canonical["'\s>]/i.test(t));
  const href = tag && /\bhref=["']([^"']+)["']/i.exec(tag)?.[1];
  if (!href) return null;
  try {
    return new URL(href.replace(/&amp;/g, '&'), url || undefined).href;
  } catch {
    return href;
  }
}

/** Two addresses the same page: scheme, host, path (a closing slash aside) and query alike; the fragment aside. */
export function samePage(a, b) {
  try {
    const x = new URL(a);
    const y = new URL(b);
    const path = (u) => u.pathname.replace(/\/+$/, '') || '/';
    return x.protocol === y.protocol && x.host.toLowerCase() === y.host.toLowerCase() && path(x) === path(y) && x.search === y.search;
  } catch {
    return a === b;
  }
}

/**
 * What a brief asked whoever builds the site to give the page that the served HTML
 * lacks, in plain words: its title, and where the brief has „Author and dates" the
 * Article structured data with the author and both dates.
 */
export function briefLacks(html, brief) {
  const out = [];
  const want = brief?.forTitle?.title;
  const served = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(String(html ?? ''))?.[1]?.replace(/&amp;/g, '&') ?? '';
  if (want && !plain(served).includes(plain(want))) out.push(`its brief's title, "${want}"`);
  if (brief?.author) {
    const a = articleOf(html);
    if (!a) out.push('the Article structured data');
    else {
      const name = brief.author.name;
      if (name && !a.authors.some((n) => plain(n) === plain(name))) out.push(`${name} as the author in its structured data`);
      const dates = ['datePublished', 'dateModified'].filter((d) => !a[d]);
      if (dates.length) out.push(`${dates.join(' and ')} in its structured data`);
    }
  }
  return out;
}

/**
 * What a page's served HTML holds before any JavaScript runs, against its brief:
 * { route, words, title, h1, missing: [lines of the brief not in the HTML], noindex,
 * canonical, elsewhere (the canonical is another page), lacks: [what the brief asked
 * for that it lacks] }. `html` null: the page could not be read. `robotsTag` is its
 * X-Robots-Tag header, `url` its own address.
 */
export function rawPage(route, html, brief, { robotsTag = null, url = null } = {}) {
  if (html === null || html === undefined) return { route, read: false };
  const text = textOf(html);
  const words = text.split(/\s+/).filter(Boolean).length;
  const meta = [...String(html).matchAll(/<meta\s+[^>]*name=["'](?:robots|googlebot)["'][^>]*>/gi)].map((m) => /content=["']([^"']*)["']/i.exec(m[0])?.[1] ?? '').join(' ');
  const noindex = /(^|[\s,])(noindex|none)\b/i.test(`${meta} ${robotsTag ?? ''}`);
  const lines = [...(brief?.unique || []), ...(brief?.adds || [])].map((c) => c.text).filter(Boolean);
  const canonical = canonicalOf(html, url);
  return {
    route,
    read: true,
    words,
    title: /<title[^>]*>\s*\S/i.test(html),
    h1: /<h1[^>]*>[\s\S]*?\S[\s\S]*?<\/h1>/i.test(html),
    missing: lines.filter((l) => !says(text, l)),
    noindex,
    canonical,
    elsewhere: Boolean(canonical && url && !samePage(canonical, url)),
    lacks: briefLacks(html, brief),
  };
}

/** The crawlers (not training ones) given a signal's `no`, as "<maker>'s <token>" tokens. */
const deniedBy = (crawlers, signal) => crawlers.filter((c) => c.kind !== 'training' && c.signals?.[signal] === 'no');

/**
 * The warnings, in plain words, one line each: a search or user crawler barred from a
 * route, or asked not to use the site in search or AI answers; a page that is nearly
 * empty without JavaScript, lacks its brief's own lines or what its brief asked for,
 * names another page as its main address or asks not to be shown. `minWords` is the
 * fewest words a page's served HTML holds before it counts as written by JavaScript.
 */
export function accessWarnings({ crawlers, pages = [], minWords }) {
  const out = [];
  for (const [signal, what] of [['search', 'shown in search results'], ['ai-input', 'used in AI answers']]) {
    const denied = deniedBy(crawlers, signal);
    if (!denied.length) continue;
    const who = denied.length > 4 ? `${denied.length} crawlers, ${denied.slice(0, 3).map((c) => c.token).join(', ')} among them` : denied.map((c) => c.token).join(', ');
    out.push(`robots.txt asks that the site's pages not be ${what} ("Content-Signal: ${signal}=no", for ${who}). It is a wish, not a block, but a service that keeps it leaves the site out.`);
  }
  for (const c of crawlers.filter((x) => x.kind !== 'training' && x.barred.length)) {
    const where = c.barred.length > 3 ? `${c.barred.length} pages, ${c.barred.slice(0, 3).map((b) => b.route).join(', ')} among them` : c.barred.map((b) => b.route).join(', ');
    out.push(`${c.maker}'s ${c.kind === 'search' ? 'search crawler' : 'fetcher for its users'} (${c.token}) may not read ${where}: robots.txt bars it (${c.own ? `its own group, "Disallow: ${c.barred[0].rule}"` : `the "*" group, "Disallow: ${c.barred[0].rule}"`}).`);
  }
  for (const p of pages.filter((x) => x.read)) {
    if (p.noindex) out.push(`${p.route} asks search engines not to show it (a "noindex").`);
    if (p.elsewhere) out.push(`${p.route} names another address as its main one (its "canonical" is ${p.canonical}), so search engines show that page instead.`);
    if (p.lacks?.length) out.push(`${p.route} lacks what its brief asked whoever builds the site for: ${p.lacks.join('; ')}.`);
    if (p.words < minWords) out.push(`${p.route} holds ${p.words} words before JavaScript runs: crawlers that run none, as some AI crawlers do, find it nearly empty.`);
    else if (!p.title || !p.h1) out.push(`${p.route} has no ${!p.title ? 'title' : 'main heading'} before JavaScript runs.`);
    const line = p.missing[0]?.replace(/[.!?]+$/, '') ?? '';
    if (p.words >= minWords && p.missing.length) out.push(`${p.route} lacks, before JavaScript runs, what its brief says only the product can say: "${line.slice(0, 70)}${line.length > 70 ? '…' : ''}"${p.missing.length > 1 ? ` and ${p.missing.length - 1} more` : ''}.`);
  }
  return out;
}
