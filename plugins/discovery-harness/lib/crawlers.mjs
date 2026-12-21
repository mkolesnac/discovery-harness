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
 */
import { says } from './brief.mjs';
import { textOf } from './sitePages.mjs';

/** robots.txt as groups: [{ agents: [lowercase tokens], rules: [{ allow, path }] }]. */
export function parseRobots(text) {
  const groups = [];
  let cur = null;
  let lastWasAgent = false;
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim();
    const m = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(line);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const value = m[2].trim();
    if (key === 'user-agent') {
      if (!cur || !lastWasAgent) groups.push((cur = { agents: [], rules: [] }));
      cur.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else if (key === 'allow' || key === 'disallow') {
      lastWasAgent = false;
      if (!cur) continue;
      // An empty Disallow allows everything: it is no rule.
      if (value === '' && key === 'disallow') continue;
      cur.rules.push({ allow: key === 'allow', path: value });
    } else lastWasAgent = false;
  }
  return groups;
}

/** The rules a crawler obeys: every group that names its token, else the `*` groups, else none. */
export function rulesFor(groups, token) {
  const t = token.toLowerCase();
  const own = groups.filter((g) => g.agents.includes(t));
  const chosen = own.length ? own : groups.filter((g) => g.agents.includes('*'));
  return { rules: chosen.flatMap((g) => g.rules), own: own.length > 0 };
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
 * names it), barred: [{ route, rule }] }]. With no robots.txt every crawler may read all.
 */
export function crawlerAccess(robotsText, routes, crawlers) {
  const groups = parseRobots(robotsText);
  return crawlers.map((c) => {
    const { rules, own } = rulesFor(groups, c.token);
    const barred = routes.map((route) => ({ route, ...allows(rules, route) })).filter((x) => !x.allowed).map(({ route, rule }) => ({ route, rule }));
    return { token: c.token, kind: c.kind, maker: c.maker, own, barred };
  });
}

/**
 * What a page's served HTML holds before any JavaScript runs, against its brief:
 * { route, words, title, h1, missing: [lines of the brief not in the HTML], noindex }.
 * `html` null: the page could not be read. `robotsTag` is its X-Robots-Tag header.
 */
export function rawPage(route, html, brief, { robotsTag = null } = {}) {
  if (html === null || html === undefined) return { route, read: false };
  const text = textOf(html);
  const words = text.split(/\s+/).filter(Boolean).length;
  const meta = [...String(html).matchAll(/<meta\s+[^>]*name=["'](?:robots|googlebot)["'][^>]*>/gi)].map((m) => /content=["']([^"']*)["']/i.exec(m[0])?.[1] ?? '').join(' ');
  const noindex = /(^|[\s,])(noindex|none)\b/i.test(`${meta} ${robotsTag ?? ''}`);
  const lines = [...(brief?.unique || []), ...(brief?.adds || [])].map((c) => c.text).filter(Boolean);
  return {
    route,
    read: true,
    words,
    title: /<title[^>]*>\s*\S/i.test(html),
    h1: /<h1[^>]*>[\s\S]*?\S[\s\S]*?<\/h1>/i.test(html),
    missing: lines.filter((l) => !says(text, l)),
    noindex,
  };
}

/**
 * The warnings, in plain words, one line each: a search or user crawler barred from a
 * route, a page that is nearly empty without JavaScript or lacks its brief's own lines,
 * a page that asks not to be shown. `minWords` is the fewest words a page's served HTML
 * holds before it counts as written by JavaScript.
 */
export function accessWarnings({ crawlers, pages = [], minWords }) {
  const out = [];
  for (const c of crawlers.filter((x) => x.kind !== 'training' && x.barred.length)) {
    const where = c.barred.length > 3 ? `${c.barred.length} pages, ${c.barred.slice(0, 3).map((b) => b.route).join(', ')} among them` : c.barred.map((b) => b.route).join(', ');
    out.push(`${c.maker}'s ${c.kind === 'search' ? 'search crawler' : 'fetcher for its users'} (${c.token}) may not read ${where}: robots.txt bars it (${c.own ? `its own group, "Disallow: ${c.barred[0].rule}"` : `the "*" group, "Disallow: ${c.barred[0].rule}"`}).`);
  }
  for (const p of pages.filter((x) => x.read)) {
    if (p.noindex) out.push(`${p.route} asks search engines not to show it (a "noindex").`);
    if (p.words < minWords) out.push(`${p.route} holds ${p.words} words before JavaScript runs: crawlers that run none, as some AI crawlers do, find it nearly empty.`);
    else if (!p.title || !p.h1) out.push(`${p.route} has no ${!p.title ? 'title' : 'main heading'} before JavaScript runs.`);
    const line = p.missing[0]?.replace(/[.!?]+$/, '') ?? '';
    if (p.words >= minWords && p.missing.length) out.push(`${p.route} lacks, before JavaScript runs, what its brief says only the product can say: "${line.slice(0, 70)}${line.length > 70 ? '…' : ''}"${p.missing.length > 1 ? ` and ${p.missing.length - 1} more` : ''}.`);
  }
  return out;
}
