/**
 * The pure half of `discovery-harness changes`: the ended weeks a release may be, the
 * week's picks checked against the evidence, and the evidence as the history keeps it.
 */
import { shiftWeek, weekRange, weeksBetween } from '../../lib/weeks.mjs';

/**
 * The ended ISO weeks a release without version tags may be, oldest first: the
 * `startWeeks` before `week`, or every week since the newest written one (26 at most).
 */
export function endedWeeks(week, written, startWeeks) {
  const weekNames = written.filter((n) => /^\d{4}-W\d{2}$/.test(n)).sort();
  const last = shiftWeek(week, -1);
  let first = shiftWeek(week, -startWeeks);
  if (weekNames.length) {
    const after = shiftWeek(weekNames.at(-1), 1);
    if (after > last) return [];
    const oldest = shiftWeek(week, -26);
    first = after < oldest ? oldest : after;
  }
  return weeksBetween(first, last).map((w) => ({ week: w, ...weekRange(w) }));
}

/** A release's evidence as the history keeps it: no diffs, no added lines. */
export function keptRelease(r) {
  return {
    name: r.name,
    tag: r.tag,
    from: r.from ?? null,
    to: r.to ?? null,
    since: r.since ?? null,
    until: r.until ?? null,
    date: r.date,
    more: r.more ?? 0,
    commits: r.commits.map((c) => ({ sha: c.sha, short: c.short, date: c.date, subject: c.subject, internal: c.internal, strings: c.strings, files: c.files.map((f) => `${f.path} (${f.kind})`) })),
  };
}

/**
 * The picks' problems against the week's evidence, one line each. A pick is
 * { release, notable: [commits], article: commit | null, question }: the notable
 * commits are of the release and change code a buyer uses; at most `maxChanges` of
 * them; an article's commit is one of them, and it answers `question`, one of
 * `questionIds`; at most `articlesLeft` articles over every pick.
 */
export function checkPicks(picks, { releases, maxChanges, articlesLeft, questionIds = null }) {
  const errors = [];
  if (!Array.isArray(picks)) return ['the picks are a JSON list of {"release", "notable", "article"}'];
  const byName = new Map(releases.map((r) => [r.name, r]));
  let articles = 0;
  for (const p of picks) {
    const r = byName.get(p.release);
    if (!r) {
      errors.push(`${p.release ?? '?'} is not a release this week's evidence lists`);
      continue;
    }
    const find = (name) => r.commits.find((c) => c.sha === name || c.short === name || (name && name.length >= 4 && c.sha.startsWith(name)));
    const notable = (p.notable || []).map((n) => [n, find(n)]);
    for (const [n, c] of notable) {
      if (!c) errors.push(`${p.release}: ${n} is not one of its commits`);
      else if (c.internal) errors.push(`${p.release}: ${c.short} ("${c.subject}") changes no code a buyer uses`);
    }
    if (notable.length > maxChanges) errors.push(`${p.release}: ${notable.length} notable changes, more than an entry takes (${maxChanges})`);
    if (p.article) {
      articles++;
      const c = find(p.article);
      if (!c || !notable.some(([, x]) => x === c)) errors.push(`${p.release}: the article's commit ${p.article} is not one of its notable changes`);
      if (!p.question) errors.push(`${p.release}: an article answers a buyer question of the set ("question"); a change that answers none goes in the changelog alone`);
      else if (questionIds && !questionIds.includes(p.question)) errors.push(`${p.release}: ${p.question} is not a question of the set`);
    }
  }
  if (articles > articlesLeft) errors.push(`${articles} article(s) picked, and the ceiling leaves room for ${articlesLeft}`);
  return errors;
}
