/**
 * The pure half of `discovery-harness watch`: which of a source's items are new since
 * the last check, what is kept as seen, what the run's verdicts may say, and the rows the
 * report shows.
 */
import { WATCH_VERDICTS } from '../../lib/defaults.mjs';
import { daysUntil, itemId } from '../../lib/watch.mjs';

/**
 * What a check of one source finds against what it saw before: { baseline (true where
 * nothing was seen of it before, or its address changed: its items become what was
 * seen, none is new), fresh (the new items, at most `max`, in the source's order), more
 * (new items past `max`), seen (the keys to keep, newest first, at most `keep`) }.
 */
export function newItems(source, items, before, { max, keep }) {
  const keys = items.map((i) => i.key);
  if (!before || before.address !== source.address) return { baseline: true, fresh: [], more: 0, seen: keys.slice(0, keep) };
  const old = new Set(before.seen);
  const all = items.filter((i) => !old.has(i.key));
  const fresh = all.slice(0, max).map((i) => ({ id: itemId(source.id, i.key), ...i }));
  return { baseline: false, fresh, more: all.length - fresh.length, seen: [...new Set([...keys, ...before.seen])].slice(0, keep) };
}

/**
 * The run's verdicts' problems, one line each. Each verdict is { item, verdict, note },
 * with `question` (a buyer question's id) for a tutorial, `route` (a page the site has)
 * for an update, and `question` as the proposed question's text for a question.
 */
export function checkVerdicts(verdicts, { items, questionIds }) {
  const errors = [];
  if (!Array.isArray(verdicts)) return ['stdin is a JSON list of verdicts: [{"item", "verdict", "note"}]'];
  const ids = new Set(items.map((i) => i.id));
  const seen = new Set();
  for (const v of verdicts) {
    const at = v?.item ?? '(no item)';
    if (!ids.has(v?.item)) errors.push(`${at}: no new item of this week has that id`);
    if (seen.has(v?.item)) errors.push(`${at}: it has two verdicts`);
    seen.add(v?.item);
    if (!WATCH_VERDICTS.includes(v?.verdict)) errors.push(`${at}: the verdict is one of ${WATCH_VERDICTS.join(', ')}`);
    if (!v?.note?.trim()) errors.push(`${at}: say in a line why`);
    if (v?.verdict === 'tutorial' && !questionIds.includes(v.question)) errors.push(`${at}: a tutorial answers a buyer question of the set (its id); a topic with none is proposed as a question first`);
    if (v?.verdict === 'question' && !v.question?.trim()) errors.push(`${at}: give the buyer question proposed, in "question"`);
    if (v?.verdict === 'update' && !/^\//.test(v.route || '')) errors.push(`${at}: an update names the page it changes, in "route" (/blog/…)`);
  }
  return errors;
}

/**
 * This week's file merged with a new check: its items kept, the new ones added, the
 * verdicts kept; each source's count of new items is the week's, and a source read for
 * the first time this week stays marked so.
 */
export function mergeWeek(prev, next) {
  if (!prev) return next;
  const have = new Set(prev.items.map((i) => i.id));
  const before = new Map((prev.sources || []).map((s) => [s.id, s]));
  return {
    ...next,
    sources: (next.sources || []).map((s) => {
      const b = before.get(s.id);
      return b ? { ...s, baseline: s.baseline || !!b.baseline, new: (b.new || 0) + s.new, more: (b.more || 0) + (s.more || 0) } : s;
    }),
    firstCheckedAt: prev.firstCheckedAt ?? prev.checkedAt,
    items: [...prev.items, ...next.items.filter((i) => !have.has(i.id))],
    verdicts: { ...(prev.verdicts || {}), ...(next.verdicts || {}) },
  };
}

/** The urgent items of a week: a regulator's or a journal's, setting a date within the window; soonest first. */
export function urgentItems(week, today) {
  return (week?.items || []).filter((i) => i.urgent && i.due && daysUntil(today, i.due) >= 0).sort((a, b) => a.due.localeCompare(b.due));
}

/**
 * The official texts the published explainers rest on: each explainer protocol with a
 * brief, and the text its brief's attempt read. [{ slug, route, name, reference, url,
 * read (the day the run read it), hash (of its text then) }].
 */
export function explainerTexts(protocols, briefs, attemptsOf) {
  const out = [];
  for (const p of protocols.filter((x) => x.kind === 'explainer')) {
    const brief = briefs.find((b) => b.research?.protocol === p.slug);
    if (!brief) continue;
    const attempt = attemptsOf(p.slug).find((a) => a.attempt === brief.research.attempt);
    const step = attempt?.steps.find((s) => s.id === p.instrument?.text);
    if (!step?.ok || !step.textHash) continue;
    out.push({ slug: p.slug, route: brief.route, name: p.instrument.name, reference: p.instrument.reference, url: step.url, read: step.readOn, hash: step.textHash });
  }
  return out;
}
