/**
 * The watch list: the sources the weekly run reads for news of the product's field,
 * kept as a Markdown file in the site's repository (`watchPath`, discovery/watch.md),
 * written by `discovery-harness watch write` alone:
 *
 *   # Watch list for Wordbill
 *
 *   Version 1, confirmed 2026-12-20.
 *
 *   | Id | Kind | Region | Name | Address | Why |
 *   | --- | --- | --- | --- | --- | --- |
 *   | w01 | regulator | US | Revenue Service | https://revenue.example/news/rss | Sets the rules for … |
 *
 * Claude drafts it from the product record and the regions (`regions` in the settings);
 * the owner confirms it. A law, a regulator or an official journal belongs to one of the
 * product's regions; a tool's releases and the field's news may be `global`. An id is
 * never given to another source. Also here, pure: reading a feed or a news page into
 * items, and finding the dates an item's text sets.
 */
import { fingerprint } from './sources.mjs';
import { WATCH_KINDS } from './defaults.mjs';

const ROW = /^\|\s*(w\d+)\s*\|\s*([a-z]+)\s*\|\s*([A-Za-z]+)\s*\|\s*(.+?)\s*\|\s*(\S+)\s*\|\s*(.+?)\s*\|\s*$/;
const unpipe = (s) => s.replace(/\\\|/g, '|');
const pipe = (s) => String(s).replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ');

/** The file parsed: { version, confirmed, sources: [{ id, kind, region, name, address, why }], retired }. */
export function parseWatch(text) {
  const v = /^Version\s+(\d+),\s+confirmed\s+(\d{4}-\d{2}-\d{2})\./m.exec(text);
  const sources = [];
  for (const line of text.split('\n')) {
    const m = ROW.exec(line);
    if (m) sources.push({ id: m[1], kind: m[2], region: m[3], name: unpipe(m[4]), address: m[5], why: unpipe(m[6]) });
  }
  const r = /^Retired:\s*(.+?)\.?\s*$/m.exec(text);
  return { version: v ? Number(v[1]) : null, confirmed: v ? v[2] : null, sources, retired: r ? r[1].split(/,\s*/).filter((id) => /^w\d+$/.test(id)) : [] };
}

/** The file's text. */
export function formatWatch({ product, version, confirmed, sources, retired = [] }) {
  return [
    `# Watch list for ${product}`,
    '',
    `Version ${version}, confirmed ${confirmed}.`,
    '',
    `The weekly run reads each source below for what it published since the last run: a regulator's news and decisions, the official journal a law is published in, the releases of a tool or a standard ${product} rests on, and news of the field. A new item is weighed against the buyer questions; one from a regulator or a journal that sets a date within weeks goes in the report under "What needs you". News is a signal, never a source a page cites. \`/discovery-harness:weekly\` changes this file when you ask it to; an id is never reused.`,
    '',
    '| Id | Kind | Region | Name | Address | Why |',
    '| --- | --- | --- | --- | --- | --- |',
    ...sources.map((s) => `| ${s.id} | ${s.kind} | ${s.region} | ${pipe(s.name)} | ${s.address} | ${pipe(s.why)} |`),
    ...(retired.length ? ['', `Retired: ${retired.join(', ')}.`] : []),
    '',
  ].join('\n');
}

/** Whether a source's region is one the product is sold in (`global` in the settings takes every one). */
export function inRegions(source, regions) {
  if (!regions?.length) return false;
  if (regions.includes('global')) return true;
  if (source.region === 'global') return source.kind === 'releases' || source.kind === 'news';
  return regions.includes(source.region);
}

/** Why a source is outside the regions, in plain words; null where it is inside. */
export function regionProblem(source, regions) {
  if (inRegions(source, regions)) return null;
  if (source.region === 'global') return `a ${source.kind === 'journal' ? 'journal' : 'regulator'} belongs to one region; name the one whose law it publishes or enforces`;
  return `its region, ${source.region}, is not one the product is sold in (${regions.join(', ')}): a law there does not apply to it`;
}

const isAddress = (a) => {
  try {
    const u = new URL(a);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
};

const normAddress = (a) => a.trim().replace(/#.*$/, '').replace(/\/+$/, '').toLowerCase();

/** The list's problems against the regions, one line each: empty when it may be written. */
export function checkWatch(list, { regions, max }) {
  const errors = [];
  if (!regions?.length) return ['the settings name no regions yet: setup works them out from the product record (setup --set regions=…)'];
  if (list.version === null) errors.push('the line "Version <n>, confirmed <date>." is missing');
  const n = list.sources.length;
  if (n === 0) errors.push('it holds no source');
  if (n > max) errors.push(`it holds ${n} sources; a watch list holds ${max} at most`);
  const ids = new Set();
  const addresses = new Set();
  for (const s of list.sources) {
    const at = s.id ? `${s.id}` : `"${s.name}"`;
    if (s.id && ids.has(s.id)) errors.push(`${at}: the id is used twice`);
    ids.add(s.id);
    if (!WATCH_KINDS.includes(s.kind)) errors.push(`${at}: unknown kind "${s.kind}" (${WATCH_KINDS.join(', ')})`);
    if (!/^([A-Z]{2}|global)$/.test(s.region || '')) errors.push(`${at}: the region is a country code (CZ), EU or global`);
    else if (WATCH_KINDS.includes(s.kind)) {
      const p = regionProblem(s, regions);
      if (p) errors.push(`${at}: ${p}`);
    }
    if (!s.name?.trim()) errors.push(`${at}: the source has no name`);
    if (!s.why?.trim()) errors.push(`${at}: say why the product's buyers care what it publishes`);
    if (!isAddress(s.address || '')) errors.push(`${at}: the address is not a web address (https://…)`);
    else if (addresses.has(normAddress(s.address))) errors.push(`${at}: ${s.address} is on the list twice`);
    else addresses.add(normAddress(s.address));
  }
  return errors;
}

/**
 * The next list from the current one and the sources wanted ([{ kind, region, name,
 * address, why }]): a source at an address already on the list keeps its id, a new one
 * takes the next free id, and the version moves when anything changed.
 */
export function nextWatch(current, wanted) {
  const byAddress = new Map((current?.sources || []).map((s) => [normAddress(s.address), s]));
  let top = Math.max(0, ...(current?.sources || []).map((s) => Number(s.id.slice(1))), ...(current?.retired || []).map((id) => Number(id.slice(1))));
  const sources = wanted.map((w) => {
    const clean = { kind: w.kind, region: w.region === 'global' ? 'global' : String(w.region || '').toUpperCase(), name: String(w.name || '').trim(), address: String(w.address || '').trim(), why: String(w.why || '').trim() };
    const old = byAddress.get(normAddress(clean.address));
    if (old) return { id: old.id, ...clean };
    top += 1;
    return { id: `w${String(top).padStart(2, '0')}`, ...clean };
  });
  const same =
    current &&
    current.sources.length === sources.length &&
    current.sources.every((s, i) => ['id', 'kind', 'region', 'name', 'address', 'why'].every((k) => s[k] === sources[i][k]));
  const kept = new Set(sources.map((s) => s.id));
  const retired = [...new Set([...(current?.retired || []), ...(current?.sources || []).map((s) => s.id).filter((id) => !kept.has(id))])].sort();
  return { version: same ? current.version : (current?.version ?? 0) + 1, sources, retired, changed: !same };
}

// ── Reading a source ─────────────────────────────────────────────────────────────

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
/** A feed's or a page's bit of text: CDATA opened, markup and entities gone, spaces collapsed. */
export function plain(s) {
  return (s || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m)
    .replace(/\s+/g, ' ')
    .trim();
}

const tag = (block, name) => {
  const m = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i').exec(block);
  return m ? plain(m[1]) : null;
};

const absolute = (href, base) => {
  try {
    const u = new URL(href.replace(/&amp;/g, '&'), base);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    u.hash = '';
    return u.href;
  } catch {
    return null;
  }
};

const isoDay = (s) => {
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
};

/**
 * The items a source shows, in its own order: an RSS or Atom feed's entries, or a news
 * page's links to its own site with text long enough to be a headline. Each
 * { key, title, url, published, summary }; `key` is what tells one item from another.
 */
export function feedItems(text, address) {
  const body = text || '';
  const out = [];
  const seen = new Set();
  const add = (item) => {
    const key = item.url || item.guid || item.title;
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push({ key, title: item.title || item.url, url: item.url, published: item.published, summary: (item.summary || '').slice(0, 600) });
  };
  if (/<rss[\s>]|<rdf:RDF[\s>]/i.test(body)) {
    for (const m of body.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)) {
      const b = m[1];
      add({ title: tag(b, 'title'), url: absolute(tag(b, 'link') || '', address), guid: tag(b, 'guid'), published: isoDay(tag(b, 'pubDate') || tag(b, 'dc:date')), summary: tag(b, 'description') });
    }
    return out;
  }
  if (/<feed[\s>]/i.test(body)) {
    for (const m of body.matchAll(/<entry(?:\s[^>]*)?>([\s\S]*?)<\/entry>/gi)) {
      const b = m[1];
      const links = [...b.matchAll(/<link\b([^>]*)\/?>/gi)].map((l) => ({ href: /href=["']([^"']+)["']/i.exec(l[1])?.[1], rel: /rel=["']([^"']+)["']/i.exec(l[1])?.[1] || 'alternate' }));
      const link = links.find((l) => l.rel === 'alternate' && l.href) || links.find((l) => l.href);
      add({ title: tag(b, 'title'), url: link ? absolute(link.href, address) : null, guid: tag(b, 'id'), published: isoDay(tag(b, 'published') || tag(b, 'updated')), summary: tag(b, 'summary') || tag(b, 'content') });
    }
    return out;
  }
  const host = (() => {
    try {
      return new URL(address).hostname.replace(/^www\./, '');
    } catch {
      return null;
    }
  })();
  const page = absolute(address, address);
  const html = body.replace(/<(script|style|noscript|nav|header|footer)\b[\s\S]*?<\/\1>/gi, ' ');
  for (const m of html.matchAll(/<a\b[^>]*\bhref=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const url = absolute(m[1], address);
    const title = plain(m[2]);
    if (!url || url === page || title.length < 15) continue;
    const h = new URL(url).hostname.replace(/^www\./, '');
    if (h !== host && !h.endsWith(`.${host}`)) continue;
    add({ title, url });
  }
  return out;
}

/** An item's id: its source's id and a short fingerprint of its key. */
export const itemId = (sourceId, key) => `${sourceId}-${fingerprint(key).slice(0, 8)}`;

// ── The dates an item sets ──────────────────────────────────────────────────────

const MONTHS_EN = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

/** Each month's names in English and in the language, as a date names them on its own and after a day ("ledna"). */
export function monthNames(language = 'en') {
  const names = new Map();
  const put = (word, m) => {
    const w = word.toLowerCase().replace(/[^\p{L}]/gu, '');
    if (w.length >= 3 && !names.has(w)) names.set(w, m);
  };
  MONTHS_EN.forEach((w, m) => put(w, m));
  for (let m = 0; m < 12; m++) {
    const d = new Date(Date.UTC(2026, m, 15));
    for (const opts of [{ month: 'long' }, { day: 'numeric', month: 'long' }]) {
      try {
        for (const part of new Intl.DateTimeFormat(language, { ...opts, timeZone: 'UTC' }).formatToParts(d)) if (part.type === 'month') put(part.value, m);
      } catch {
        /* a language Intl does not know: English alone */
      }
    }
  }
  return names;
}

const valid = (y, m, d) => {
  const t = new Date(Date.UTC(y, m, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : null;
};

/**
 * The dates a text names, as YYYY-MM-DD, in the order they appear, once each: 2027-01-31,
 * 31.1.2027, 31 January 2027, January 31, 2027, and the same with the language's month
 * names (31. ledna 2027).
 */
export function datesIn(text, language = 'en') {
  const t = text || '';
  const months = monthNames(language);
  const found = [];
  const push = (at, iso) => iso && found.push({ at, iso });
  for (const m of t.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) push(m.index, valid(+m[1], +m[2] - 1, +m[3]));
  for (const m of t.matchAll(/\b(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{4})\b/g)) push(m.index, valid(+m[3], +m[2] - 1, +m[1]));
  for (const m of t.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)?\.?\s+(\p{L}{3,})\.?,?\s+(\d{4})\b/gu)) {
    const mo = months.get(m[2].toLowerCase());
    if (mo !== undefined) push(m.index, valid(+m[3], mo, +m[1]));
  }
  for (const m of t.matchAll(/(\p{L}{3,})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/gu)) {
    const mo = months.get(m[1].toLowerCase());
    if (mo !== undefined) push(m.index, valid(+m[3], mo, +m[2]));
  }
  return [...new Set(found.sort((a, b) => a.at - b.at).map((f) => f.iso))];
}

const dayMs = 86400000;
export const daysUntil = (today, iso) => Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / dayMs);

/** The dates after today and at most `days` ahead, soonest first. */
export function upcoming(dates, today, days) {
  return [...new Set(dates)].filter((d) => {
    const n = daysUntil(today, d);
    return n > 0 && n <= days;
  }).sort();
}

/** Whether new items of a source are weighed for the dates they set: a regulator's and an official journal's are. */
export const setsDates = (source) => source.kind === 'regulator' || source.kind === 'journal';

const hostOf = (u) => {
  try {
    return new URL(u).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return null;
  }
};

/**
 * Claims that rest on a news source of the watch list, one line each: news is a signal
 * of what buyers may ask, never the source a page cites.
 */
export function newsSourceProblems(claims, list) {
  const news = new Set((list?.sources || []).filter((s) => s.kind === 'news').map((s) => hostOf(s.address)).filter(Boolean));
  if (!news.size) return [];
  return claims
    .filter((c) => c?.source?.url)
    .filter((c) => {
      const h = hostOf(c.source.url);
      return h && [...news].some((n) => h === n || h.endsWith(`.${n}`));
    })
    .map((c) => `claim "${c.text.slice(0, 60)}": ${hostOf(c.source.url)} is news on the watch list, a signal and never a source; cite the official text or the page the news reports on`);
}
