#!/usr/bin/env node
/**
 * posts — drafts of posts for the product's own social profiles: one about each page
 * the site published or refreshed, for each network the settings name (`social`), and,
 * rarely, one about a watch-list item worth acting on. The plugin never posts: the
 * owner does, then says where.
 *
 *   discovery-harness posts due [--json]
 *       what a post could be written about: the live pages written or refreshed in the
 *       last `postArticleWeeks` weeks, and the watch items of this week and last that
 *       were weighed as worth acting on, each with the networks that have no post about
 *       it yet; the week's ceiling, how many live pages are recent enough for a post
 *       (whatever the profiles) and the drafts still waiting for the owner
 *   discovery-harness posts write < draft.json
 *       checks a draft against the rules (lib/post.mjs → checkPost: an article post's
 *       claims are its brief's and its page is live, a news post rests on the item's
 *       official page and never on news, the post leads with its finding, every number
 *       in a claim, links only to the page, the item's page or the site, the network's
 *       length, the hashtags, the caps), then keeps it outside git and prints its slug
 *       and the path of the copy the owner reads
 *   discovery-harness posts list [--json]
 *       every draft and where it stands: not posted yet, posted (where) or dropped
 *   discovery-harness posts show <slug>
 *       the copy the owner reads: the text to post, from which profile, and what it
 *       rests on
 *   discovery-harness posts posted <slug> --url <address> [--date <YYYY-MM-DD>]
 *       the owner posted it there
 *   discovery-harness posts dropped <slug> --why <text>
 *       the owner will not post it
 *
 * Exit 0 · 1 the draft has problems · 2 used wrongly · 3 no settings file.
 *
 * Tested by `posts.test.mjs`.
 */

import { resolveSite } from '../../lib/config.mjs';
import { DEFAULTS, SOCIAL_NETWORKS } from '../../lib/defaults.mjs';
import { HarnessError, UsageError } from '../../lib/errors.mjs';
import { checkPost, formatPost, postRecord, postSlug, statusLine, subjectOf, versionOf } from '../../lib/post.mjs';
import { config, parseFlags, runMain, todayFrom } from '../../lib/tool.mjs';
import { addDays, shiftWeek, weekOf } from '../../lib/weeks.mjs';
import { factSectionsOf, listBriefs, liveUrl } from '../brief/briefStore.mjs';
import { listPosts, newestIndex, readPost, readWatchList, savePost, watchItems } from './postsStore.mjs';

const readStdin = async () => {
  let s = '';
  for await (const chunk of process.stdin) s += chunk;
  return s;
};

const SUBS = ['due', 'write', 'list', 'show', 'posted', 'dropped'];

async function main() {
  const [sub, ...rest] = process.argv.slice(2);
  if (!SUBS.includes(sub)) throw new UsageError(`posts takes ${SUBS.join(', ')}`);
  const { flags, positional } = parseFlags(rest, { json: 'bool', url: 'string', date: 'string', why: 'string' });
  const cfg = config();
  const today = flags.date ?? todayFrom();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) throw new UsageError('--date takes YYYY-MM-DD');
  const state = cfg.stateDir;
  const social = cfg.social ?? null;
  const profileOf = (network) => (social || []).find((s) => s.network === network)?.profile ?? null;

  if (sub === 'due') {
    const existing = listPosts(state);
    const index = newestIndex(cfg.historyDir);
    const networks = (social || []).map((s) => s.network);
    const has = (key, network) => existing.some((e) => subjectOf(e) === key && e.network === network);
    const since = addDays(today, -7 * DEFAULTS.postArticleWeeks);
    const recent = listBriefs(cfg.projectRoot)
      .map((b) => ({ b, live: liveUrl(b, cfg.siteUrl, index), version: versionOf(b) }))
      .filter(({ live, version }) => live && version && version >= since);
    const articles = recent
      .map(({ b, live, version }) => ({ slug: b.slug, route: b.route, question: b.question, live, version, networks: networks.filter((n) => !has(`article:${b.slug}:${version}`, n)) }))
      .filter((a) => a.networks.length);
    const weeks = [weekOf(today), shiftWeek(weekOf(today), -1)];
    const news = watchItems(cfg.historyDir)
      .filter((i) => weeks.includes(i.week) && i.sourceKind !== 'news' && i.verdict && i.verdict.verdict !== 'none')
      .map((i) => ({ item: i.id, week: i.week, source: i.sourceName, title: i.title, url: i.url, due: i.due, verdict: i.verdict.verdict, note: i.verdict.note, networks: networks.filter((n) => !has(`news:${i.id}`, n)) }))
      .filter((i) => i.networks.length);
    const thisWeek = existing.filter((e) => weekOf(e.written) === weekOf(today));
    const out = {
      social: social === null ? 'not asked' : social.length ? social : 'none',
      pagesToPost: recent.length,
      cap: { max: DEFAULTS.maxPostsPerWeek, writtenThisWeek: thisWeek.length, newsItemsMax: DEFAULTS.maxNewsPostsPerWeek, newsItemsThisWeek: new Set(thisWeek.filter((e) => e.kind === 'news').map((e) => e.item)).size },
      articles: networks.length ? articles : [],
      news: networks.length ? news : [],
      waiting: existing.filter((e) => e.status === 'drafted').map((e) => e.slug),
    };
    if (flags.json) console.log(JSON.stringify(out, null, 2));
    else if (social === null) console.log('no social profiles set yet: the weekly run asks the owner which networks the product posts on');
    else if (!social.length) console.log('the owner posts on no social network: nothing is due');
    else {
      const L = [`${out.cap.writtenThisWeek} of ${out.cap.max} drafts written this week`];
      for (const a of out.articles) L.push(`page ${a.route} (${a.live}): ${a.networks.join(', ')}`);
      for (const n of out.news) L.push(`item ${n.item} "${n.title}" (${n.verdict}): ${n.networks.join(', ')}`);
      if (!out.articles.length && !out.news.length) L.push('nothing new to post about');
      console.log(L.join('\n'));
    }
    return 0;
  }

  if (sub === 'write') {
    if (positional.length) throw new UsageError(`unexpected argument "${positional[0]}"`);
    let p;
    try {
      p = JSON.parse(await readStdin());
    } catch {
      throw new UsageError('posts write: stdin is not JSON');
    }
    const existing = listPosts(state);
    const brief = p?.kind === 'article' && p.article ? listBriefs(cfg.projectRoot).find((b) => b.slug === p.article) ?? null : null;
    const live = brief ? liveUrl(brief, cfg.siteUrl, newestIndex(cfg.historyDir)) : null;
    const item = p?.kind === 'news' && p.item ? watchItems(cfg.historyDir).find((i) => i.id === p.item) ?? null : null;
    const errors = checkPost(p, {
      social: social || [],
      today,
      existing,
      siteUrl: cfg.siteUrl,
      brief,
      live,
      item,
      factSections: p?.kind === 'news' ? factSectionsOf(resolveSite(cfg)) : {},
      watchList: readWatchList(cfg.projectRoot),
    });
    if (errors.length) {
      console.log(errors.join('\n'));
      return 1;
    }
    const slug = postSlug(p, existing.map((e) => e.slug));
    const path = savePost(state, postRecord(p, { brief, live, item, today, slug }), profileOf(p.network));
    console.log(`wrote ${slug}\n${path}`);
    return 0;
  }

  if (sub === 'list') {
    const all = listPosts(state);
    if (flags.json) console.log(JSON.stringify(all.map((p) => ({ slug: p.slug, kind: p.kind, network: p.network, about: p.kind === 'article' ? p.route : p.itemUrl, written: p.written, status: p.status, posted: p.posted ?? null })), null, 2));
    else console.log(all.length ? all.map((p) => `${p.slug}: ${SOCIAL_NETWORKS[p.network]?.name ?? p.network} post about ${p.kind === 'article' ? p.route : `"${p.itemTitle}"`}, ${statusLine(p)}`).join('\n') : 'no drafts yet');
    return 0;
  }

  const [slug] = positional;
  if (!slug || positional.length > 1) throw new UsageError(`usage: discovery-harness posts ${sub} <slug>`);
  const p = readPost(state, slug);
  if (!p) throw new HarnessError(`there is no draft ${slug}`);
  if (sub === 'show') {
    console.log(formatPost(p, profileOf(p.network)));
    return 0;
  }
  if (sub === 'posted') {
    if (!flags.url || !/^https?:\/\//.test(flags.url)) throw new UsageError('posts posted needs --url <the address of the post>');
    p.status = 'posted';
    p.posted = { url: flags.url, on: today };
    delete p.dropped;
  } else {
    if (!flags.why?.trim()) throw new UsageError('posts dropped needs --why <text>');
    p.status = 'dropped';
    p.dropped = { why: flags.why.trim(), on: today };
  }
  savePost(state, p, profileOf(p.network));
  console.log(`${slug}: ${statusLine(p)}`);
  return 0;
}

runMain('posts', main);
