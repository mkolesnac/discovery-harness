#!/usr/bin/env node
/**
 * mention — the drafts of mentions on other sites (part 3): text for the owner to post
 * where AI assistants cite a page without naming the product. The plugin never posts:
 * the owner does, then says where.
 *
 *   discovery-harness mention write < draft.json
 *       checks a draft against the rules (lib/mention.mjs → checkMention: every claim on
 *       a fact or a dated source, every number of the text in a claim, no review, rating
 *       or quote, the poster's disclosure in a reply or a note to an author, the place's
 *       rules read first, a reply that answers before it names the product, a review
 *       request that offers nothing, a correction that quotes the wrong sentence and
 *       answers a finding of `facts`, the caps), then keeps it outside git and prints its
 *       slug and the path of the copy the owner reads
 *   discovery-harness mention list [--json]
 *       every draft and where it stands: not posted yet, posted (where, and whether it
 *       was still up when last checked) or dropped
 *   discovery-harness mention show <slug>
 *       the copy the owner reads: the text to post, where, and what it rests on
 *   discovery-harness mention posted <slug> --url <address> [--date <YYYY-MM-DD>]
 *       the owner posted it there
 *   discovery-harness mention dropped <slug> --why <text>
 *       the owner will not post it
 *   discovery-harness mention check [--json]
 *       fetches every posted mention's address and records whether it is still up and
 *       still names the product; does nothing where none is posted
 *
 * Exit 0 · 1 the draft has problems · 2 used wrongly · 3 no settings file.
 *
 * Tested by `mention.test.mjs`.
 */

import { resolveSite } from '../../lib/config.mjs';
import { DEFAULTS } from '../../lib/defaults.mjs';
import { HarnessError, UsageError } from '../../lib/errors.mjs';
import { listWeeks, readWeek } from '../../lib/history.mjs';
import { checkMention, formatMention, mentionSlug, placeKey, statusLine } from '../../lib/mention.mjs';
import { request } from '../../lib/net.mjs';
import { config, parseFlags, runMain, todayFrom } from '../../lib/tool.mjs';
import { factSectionsOf } from '../brief/briefStore.mjs';
import { listMentions, readMention, readSkipped, saveMention } from './mentionStore.mjs';
import { pageCheck } from './mentionLib.mjs';

const readStdin = async () => {
  let s = '';
  for await (const chunk of process.stdin) s += chunk;
  return s;
};

const SUBS = ['write', 'list', 'show', 'posted', 'dropped', 'check'];

async function main() {
  const [sub, ...rest] = process.argv.slice(2);
  if (!SUBS.includes(sub)) throw new UsageError(`mention takes ${SUBS.join(', ')}`);
  const { flags, positional } = parseFlags(rest, { json: 'bool', url: 'string', date: 'string', why: 'string' });
  const cfg = config();
  const today = flags.date ?? todayFrom();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) throw new UsageError('--date takes YYYY-MM-DD');
  const names = [cfg.product.name, ...(cfg.product.aliases || [])];
  const state = cfg.stateDir;

  if (sub === 'write') {
    if (positional.length) throw new UsageError(`unexpected argument "${positional[0]}"`);
    let m;
    try {
      m = JSON.parse(await readStdin());
    } catch {
      throw new UsageError('mention write: stdin is not JSON');
    }
    const existing = listMentions(state);
    const errors = checkMention(m, {
      factSections: factSectionsOf(resolveSite(cfg)),
      names,
      today,
      existing,
      skipped: readSkipped(state).map((s) => s.key),
      maxPerWeek: DEFAULTS.maxMentionsPerWeek,
      siteDays: DEFAULTS.mentionSiteDays,
      maxChars: DEFAULTS.mentionMaxChars,
      corrections: listWeeks(cfg.historyDir)
        .slice(-DEFAULTS.factWeeks * 3)
        .flatMap((w) => (readWeek(cfg.historyDir, w, 'facts')?.findings || []).filter((f) => f.finding).flatMap((f) => f.routes.filter((r) => r.route === 'correction').map((r) => r.url))),
    });
    if (errors.length) {
      console.log(errors.join('\n'));
      return 1;
    }
    const slug = mentionSlug(m, existing.map((e) => e.slug));
    const path = saveMention(state, { slug, ...m, place: { ...m.place, key: placeKey(m.place.url) }, written: today, status: 'drafted', checks: [] });
    console.log(`wrote ${slug}\n${path}`);
    return 0;
  }

  if (sub === 'list') {
    const all = listMentions(state);
    if (flags.json) console.log(JSON.stringify(all.map((m) => ({ slug: m.slug, kind: m.kind, place: m.place.url, written: m.written, status: m.status, posted: m.posted ?? null, lastCheck: m.checks?.at(-1) ?? null })), null, 2));
    else console.log(all.length ? all.map((m) => `${m.slug}: ${m.kind} for ${m.place.url}, ${statusLine(m)}`).join('\n') : 'no drafts yet');
    return 0;
  }

  if (sub === 'check') {
    const posted = listMentions(state).filter((m) => m.status === 'posted');
    const out = [];
    for (const m of posted) {
      let res = null;
      let error = null;
      try {
        res = await request({ url: m.posted.url });
      } catch (err) {
        if (!(err instanceof HarnessError)) throw err;
        error = err.message;
      }
      const c = { on: today, ...pageCheck(res, names, error) };
      m.checks = [...(m.checks || []).filter((x) => x.on !== today), c];
      saveMention(state, m);
      out.push({ slug: m.slug, url: m.posted.url, ...c });
    }
    if (flags.json) console.log(JSON.stringify(out, null, 2));
    else console.log(out.length ? out.map((c) => `${c.slug}: ${c.up ? `up${c.namesProduct ? '' : ', no longer names the product'}` : `gone (${c.error ?? `HTTP ${c.status}`})`}`).join('\n') : 'nothing posted yet');
    return 0;
  }

  const [slug] = positional;
  if (!slug || positional.length > 1) throw new UsageError(`usage: discovery-harness mention ${sub} <slug>`);
  const m = readMention(state, slug);
  if (!m) throw new HarnessError(`there is no draft ${slug}`);
  if (sub === 'show') {
    console.log(formatMention(m));
    return 0;
  }
  if (sub === 'posted') {
    if (!flags.url || !/^https?:\/\//.test(flags.url)) throw new UsageError('mention posted needs --url <the address of the post>');
    m.status = 'posted';
    m.posted = { url: flags.url, on: today };
    delete m.dropped;
  } else {
    if (!flags.why?.trim()) throw new UsageError('mention dropped needs --why <text>');
    m.status = 'dropped';
    m.dropped = { why: flags.why.trim(), on: today };
  }
  saveMention(state, m);
  console.log(`${slug}: ${statusLine(m)}`);
  return 0;
}

runMain('mention', main);
