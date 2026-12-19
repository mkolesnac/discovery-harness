/**
 * The site's pages as a reader meets them: each one's address, title, main heading and
 * description. Read from the live site where it has a public address (the sitemaps its
 * robots.txt names, else /sitemap.xml and /sitemap-index.xml, a sitemap index followed
 * one level), else from the site's source folder (`siteRoot`) before launch. Shared by
 * `index-status` (the addresses) and `gaps` (what each page answers).
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative, sep } from 'node:path';

import { HarnessError } from './errors.mjs';
import { request } from './net.mjs';

/** The sitemaps robots.txt names (`Sitemap: <url>` lines). */
export function sitemapsFromRobots(text) {
  return [...(text || '').matchAll(/^\s*sitemap:\s*(\S+)\s*$/gim)].map((m) => m[1]);
}

const unescape = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#39;/g, "'");

/** A sitemap's <loc>s: { kind: 'index' | 'urlset' | null, locs }. */
export function parseSitemap(xml) {
  const kind = /<sitemapindex[\s>]/i.test(xml) ? 'index' : /<urlset[\s>]/i.test(xml) ? 'urlset' : null;
  const locs = [...(xml || '').matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/gi)].map((m) => unescape(m[1]));
  return { kind, locs };
}

/** Where to look for sitemaps when robots.txt names none. */
export function defaultSitemaps(siteUrl) {
  const base = siteUrl.replace(/\/+$/, '');
  return [`${base}/sitemap.xml`, `${base}/sitemap-index.xml`];
}

const strip = (s) => unescape(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

/**
 * The site's own pages a text links to, as paths ("/pricing"), each once, in order:
 * relative links and links to `siteUrl`'s host, without their query or fragment; links
 * to other sites, to files (an extension other than .html) and mailto: left out. Reads
 * <a href> and Markdown links.
 */
export function readLinks(text, siteUrl = null) {
  const host = siteUrl ? new URL(siteUrl).host : null;
  const hrefs = [...(text || '').matchAll(/<a\s[^>]*href=["']([^"']+)["']/gi), ...(text || '').matchAll(/\]\((\/[^)\s]*)\)/g)].map((m) => unescape(m[1].trim()));
  const out = [];
  for (const h of hrefs) {
    let path;
    if (/^https?:\/\//i.test(h)) {
      let u;
      try {
        u = new URL(h);
      } catch {
        continue;
      }
      if (!host || u.host !== host) continue;
      path = u.pathname;
    } else if (h.startsWith('/') && !h.startsWith('//')) path = h.split(/[?#]/)[0];
    else continue;
    if (/\.[a-z0-9]+$/i.test(path) && !/\.html?$/i.test(path)) continue;
    path = path.replace(/\/index\.html?$/i, '/').replace(/\.html?$/i, '').replace(/(.)\/+$/, '$1') || '/';
    if (!out.includes(path)) out.push(path);
  }
  return out;
}

/** A served page's title, first <h1>, meta description and the site's pages it links to. */
export function readHtml(html, siteUrl = null) {
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1];
  const h1 = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1];
  const desc = /<meta\s+[^>]*name=["']description["'][^>]*content=["']([^"']*)["']/i.exec(html)?.[1] ?? /<meta\s+[^>]*content=["']([^"']*)["'][^>]*name=["']description["']/i.exec(html)?.[1];
  return { title: title ? strip(title) : null, h1: h1 ? strip(h1) : null, description: desc ? strip(desc) : null, links: readLinks(html, siteUrl) };
}

/**
 * A page's words as a reader reads them: the text of its <main> (else its <body>, else
 * the whole file less its frontmatter), without scripts, styles, tags or Markdown marks.
 * An update to a page (part 5) quotes these.
 */
export function textOf(content) {
  const c = String(content ?? '');
  const body = /<main[^>]*>([\s\S]*?)<\/main>/i.exec(c)?.[1] ?? /<body[^>]*>([\s\S]*?)<\/body>/i.exec(c)?.[1] ?? c.replace(/^---\n[\s\S]*?\n---/, '');
  const noCode = body.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, ' ').replace(/^(import|export)\s.*$/gm, ' ');
  const md = noCode.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/^\s{0,3}(#{1,6}|[-*+]|\d+[.)])\s+/gm, '').replace(/(\*\*|__|\*|`)/g, '');
  return strip(md);
}

/** A source file's title and main heading: frontmatter `title:`, <title>, <h1>, or a Markdown `# ` heading. */
export function readSource(text) {
  const front = /^---\n([\s\S]*?)\n---/.exec(text)?.[1] ?? '';
  const fmTitle = /^title:\s*["']?(.+?)["']?\s*$/m.exec(front)?.[1] ?? null;
  const fmDesc = /^description:\s*["']?(.+?)["']?\s*$/m.exec(front)?.[1] ?? null;
  const html = readHtml(text);
  const links = readLinks(text);
  const md = /^#\s+(.+)$/m.exec(text.replace(/^---\n[\s\S]*?\n---/, ''))?.[1] ?? null;
  const looksLikeExpr = (s) => s && /[{}]/.test(s);
  return {
    title: fmTitle ?? (looksLikeExpr(html.title) ? null : html.title),
    h1: (looksLikeExpr(html.h1) ? null : html.h1) ?? md,
    description: fmDesc ?? html.description,
    links,
  };
}

/** The route a source file serves: `src/pages/blog/a.astro` → `/blog/a`, `index` → its folder. */
export function routeOf(file) {
  const parts = file.split(sep).join('/').split('/');
  const at = parts.lastIndexOf('pages') >= 0 ? parts.lastIndexOf('pages') : parts.lastIndexOf('content') >= 0 ? parts.lastIndexOf('content') : -1;
  const rest = (at >= 0 ? parts.slice(at + 1) : parts).join('/').replace(/\.[a-z]+$/, '');
  const route = `/${rest}`.replace(/\/index$/, '/').replace(/^\/\/$/, '/');
  return route === '' ? '/' : route;
}

const PAGE_EXT = new Set(['.md', '.mdx', '.astro', '.html', '.svelte', '.vue', '.njk', '.hbs']);
const SKIP_DIRS = new Set(['node_modules', 'dist', 'build', '.git', '.astro', '.next', '.svelte-kit', 'public', 'components', 'layouts']);

/** The pages of a source folder: [{ route, file, title, h1, description, links }], those with neither title nor heading left out. */
export function sourcePages(root, max) {
  const out = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir).sort()) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) {
        if (!SKIP_DIRS.has(name) && !name.startsWith('.') && !name.startsWith('_')) walk(full);
      } else if (PAGE_EXT.has(extname(name)) && !name.startsWith('_') && out.length < max) {
        const r = readSource(readFileSync(full, 'utf8'));
        if (r.title || r.h1) out.push({ route: routeOf(relative(root, full)), file: relative(root, full), ...r });
      }
    }
  };
  if (existsSync(root)) walk(root);
  return out;
}

async function fetchText(url, env) {
  try {
    const res = await request({ url }, env);
    return res.status === 200 ? res.text : null;
  } catch (err) {
    if (err instanceof HarnessError) return null;
    throw err;
  }
}

/** The live site's sitemap addresses: { sitemaps, urls, looked }. */
export async function sitemapUrls(siteUrl, env = process.env) {
  const robots = await fetchText(`${siteUrl.replace(/\/+$/, '')}/robots.txt`, env);
  const named = sitemapsFromRobots(robots);
  const looked = named.length ? named : defaultSitemaps(siteUrl);
  const sitemaps = [];
  const urls = new Set();
  for (const sm of looked) {
    const xml = await fetchText(sm, env);
    if (!xml) continue;
    const parsed = parseSitemap(xml);
    sitemaps.push(sm);
    if (parsed.kind === 'index') {
      for (const child of parsed.locs) {
        const childXml = await fetchText(child, env);
        if (childXml) parseSitemap(childXml).locs.forEach((u) => urls.add(u));
      }
    } else parsed.locs.forEach((u) => urls.add(u));
    if (!named.length) break;
  }
  return { sitemaps, urls: [...urls], looked };
}

/** The live site's pages, each read: [{ url, route, title, h1, description, links }]. */
export async function livePages(siteUrl, max, env = process.env) {
  const { urls } = await sitemapUrls(siteUrl, env);
  const out = [];
  for (const url of urls.slice(0, max)) {
    const html = await fetchText(url, env);
    out.push({ url, route: new URL(url).pathname, ...(html ? readHtml(html, siteUrl) : { title: null, h1: null, description: null, links: [] }), served: !!html });
  }
  return out;
}
