/**
 * The app's changes (part 6): which commits make up a release, which of them a buyer
 * could notice, and the changelog entry written for a release, kept in the site's
 * repository (`discovery/changelog/<release>.md`), written by `discovery-harness changes
 * write` alone. Its form:
 *
 *   # Wordbill v1.4.0
 *
 *   Changelog entry for Wordbill's app, written 2026-12-17. Language: en.
 *
 *   - Release: v1.4.0
 *   - Released: 2026-12-15
 *   - Commits: 1a2b3c4..5d6e7f8
 *
 *   ## What changed
 *
 *   - Jobs due within 24 hours take a rush fee of 25%. [change: 5d6e7f8, 2026-12-14] [fact: What it does]
 *
 * Every line rests on one commit or more of the release (`[change: <commit>, <its
 * date>]`), and may rest on a section of the product record too. A number in a line is
 * in its commits (their message or the lines they add) or in that section.
 */
import { factSection, hasQuote, hasRating, numbersIn, SUPERLATIVE } from './brief.mjs';

/** A version tag: v1.4.0, 1.4, 2026.12.1, v2.0.0-beta.1. */
export const VERSION_TAG = /^v?\d+(\.\d+){0,3}([-+.][0-9A-Za-z.-]+)?$/;

/** A file's part in a commit: `test`, `deps`, `ci`, `docs`, `tooling` or `code`. */
export function fileKind(path, addedLines = []) {
  const p = path.toLowerCase();
  const base = p.split('/').pop();
  if (/(^|\/)(tests?|__tests__|spec|specs|e2e|fixtures?|__mocks__)\//.test(p) || /\.(test|spec)\.[a-z0-9]+$/.test(p) || /_test\.(go|py|rb)$/.test(p)) return 'test';
  if (/^(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|cargo\.lock|go\.sum|gemfile\.lock|poetry\.lock|composer\.lock|pubspec\.lock|podfile\.lock|package\.resolved|uv\.lock)$/.test(base)) return 'deps';
  if (base === 'package.json' && addedLines.length && addedLines.every((l) => /^\s*"[^"]+":\s*"[\^~>=<]*[\d*][^"]*",?\s*$/.test(l) || /^\s*[{}],?\s*$/.test(l))) return 'deps';
  if (/^\.(github|gitlab|circleci|buildkite)\//.test(p) || /^(\.gitlab-ci\.yml|\.travis\.yml|jenkinsfile|azure-pipelines\.yml)$/.test(base)) return 'ci';
  if (/\.(md|mdx|rst|adoc)$/.test(p) || /^docs?\//.test(p) || /^(license|changelog|authors)(\.|$)/.test(base)) return 'docs';
  if (/^\.(eslintrc|prettierrc|editorconfig|gitignore|gitattributes|nvmrc|npmrc|stylelintrc)/.test(base) || /^(tsconfig.*\.json|eslint\.config\.\w+|prettier\.config\.\w+|biome\.json|vitest\.config\.\w+|jest\.config\.\w+|renovate\.json|\.?dependabot\.yml)$/.test(base)) return 'tooling';
  return 'code';
}

const INTERNAL_SUBJECT = /^(chore|refactor|test|tests|ci|build|style|docs|deps|perf)(\([^)]*\))?!?:/i;

/** Whether a commit is one no buyer could notice: it changes no code, or says it is a chore. */
export function likelyInternal(subject, files) {
  if (!files.some((f) => f.kind === 'code')) return true;
  return INTERNAL_SUBJECT.test(subject || '') || /^(bump|update) (the )?(dependenc|deps\b|version)/i.test(subject || '');
}

/**
 * The words a commit adds that a user may read: string literals with a space or that
 * start with a capital, and text between tags, from the lines it adds to code. Each once,
 * at most `max`.
 */
export function userStrings(addedLines, max = 20) {
  const out = new Set();
  for (const line of addedLines) {
    if (/^\s*(import|export \* from|from |require\(|#include|using |package )/.test(line)) continue;
    for (const m of line.matchAll(/(["'`])((?:\\.|(?!\1).){3,120})\1/g)) {
      const s = m[2].trim();
      if (!/[A-Za-z]/.test(s) || /^[./@#]|\/|\.\w{2,4}$|^\w+[-_]\w+$/.test(s) || /\$\{/.test(s)) continue;
      if (/\s/.test(s) || /^[A-Z][a-z]{3,}/.test(s)) out.add(s);
    }
    for (const m of line.matchAll(/>([^<>{}]*[A-Za-z][^<>{}]*)</g)) if (m[1].trim().length >= 3) out.add(m[1].trim());
    if (out.size >= max) break;
  }
  return [...out].slice(0, max);
}

/** The lines a unified diff adds, by file: Map(path → [lines]). */
export function addedByFile(diff) {
  const out = new Map();
  let cur = null;
  for (const line of (diff || '').split('\n')) {
    const f = /^\+\+\+ b\/(.+)$/.exec(line);
    if (f) {
      cur = f[1];
      if (!out.has(cur)) out.set(cur, []);
    } else if (/^\+\+\+ \/dev\/null/.test(line)) cur = null;
    else if (cur && line.startsWith('+') && !line.startsWith('+++')) out.get(cur).push(line.slice(1));
  }
  return out;
}

/** The parts of a unified diff for some files, cut to `maxChars`. */
export function diffOf(diff, keep, maxChars) {
  const parts = (diff || '').split(/^(?=diff --git )/m).filter((p) => {
    const m = /^diff --git a\/(\S+) b\/(\S+)/.exec(p);
    return m && keep(m[2]);
  });
  const text = parts.join('');
  return text.length > maxChars ? `${text.slice(0, maxChars)}\n… (${text.length - maxChars} more characters)` : text;
}

/** A release's name as a file name: v1.4.0 → v1-4-0, 2026-W50 → 2026-w50. */
export function releaseSlug(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'release';
}

/**
 * Which releases have no entry yet: [{ name, tag, from, to, since, until }], oldest
 * first. With version tags, a release is a tag, from the tag before it (`from`) to it
 * (`to`); with none, a release is an ISO week of commits (`since`, `until`), and only
 * weeks that have ended count. The first time (no entry yet) it is the newest release
 * alone, or, with no tags, the last `startWeeks` weeks together, named by the newest:
 * nothing older is written about.
 *
 * `tags` are the version tags reachable from the app's HEAD, oldest first ({ name,
 * date }); `written` the entries' release names; `lastWeeks` the ended ISO weeks,
 * oldest first, each { week, start, end }, the newest last.
 */
export function pendingReleases({ tags, written, lastWeeks, startWeeks }) {
  const done = new Set(written);
  if (tags.length) {
    const lastDone = tags.map((t) => t.name).findLastIndex((n) => done.has(n));
    const from = lastDone === -1 ? tags.length - 1 : lastDone + 1;
    return tags.slice(from).map((t, i) => {
      const at = from + i;
      return { name: t.name, tag: t.name, from: at > 0 ? tags[at - 1].name : null, to: t.name, date: t.date };
    });
  }
  if (!lastWeeks.length) return [];
  const weekNames = written.filter((n) => /^\d{4}-W\d{2}$/.test(n)).sort();
  if (!weekNames.length) {
    const span = lastWeeks.slice(-startWeeks);
    return [{ name: span.at(-1).week, tag: null, since: span[0].start, until: span.at(-1).end, date: span.at(-1).end }];
  }
  const newest = weekNames.at(-1);
  return lastWeeks.filter((w) => w.week > newest).map((w) => ({ name: w.week, tag: null, since: w.start, until: w.end, date: w.end }));
}

const CHANGE = /\[change:\s*([0-9a-f]{4,40}),\s*(\d{4}-\d{2}-\d{2})\]/g;
const FACT = /\[fact:\s*([^\]]+)\]/;

/** The entry's text from its JSON (`changes write`'s stdin) and the release found. */
export function formatEntry(e, { product, release, commits, written, language }) {
  const short = (sha) => commits.get(sha)?.short ?? sha;
  const range = release.tag ? `${release.from ? `${release.from}..` : 'up to '}${release.to}` : `${release.since} to ${release.until}`;
  return [
    `# ${e.title?.trim() || `${product} ${release.name}`}`,
    '',
    `Changelog entry for ${product}'s app, written ${written}. Language: ${language}.`,
    '',
    `- Release: ${release.name}`,
    `- Released: ${release.date}`,
    `- Commits: ${range}`,
    '',
    '## What changed',
    '',
    ...e.changes.map((c) => `- ${c.text.trim()} ${c.commits.map((s) => `[change: ${short(s)}, ${commits.get(s)?.date ?? '?'}]`).join(' ')}${c.fact ? ` [fact: ${c.fact}]` : ''}`),
    '',
  ].join('\n');
}

/** The entry parsed back. */
export function parseEntry(text) {
  const field = (name) => new RegExp(`^- ${name}:\\s*(.+)$`, 'm').exec(text)?.[1]?.trim() ?? null;
  const body = text.split(/^## What changed\s*$/m)[1] ?? '';
  return {
    title: /^#\s+(.+)$/m.exec(text)?.[1] ?? null,
    written: /written (\d{4}-\d{2}-\d{2})/.exec(text)?.[1] ?? null,
    release: field('Release'),
    released: field('Released'),
    commits: field('Commits'),
    changes: body
      .split('\n')
      .filter((l) => /^-\s+/.test(l))
      .map((l) => {
        const commits = [...l.matchAll(CHANGE)].map((m) => ({ commit: m[1], date: m[2] }));
        const fact = FACT.exec(l)?.[1]?.trim() ?? null;
        const text = l.replace(/^-\s+/, '').replace(/\s*\[(change|fact):[^\]]*\]/g, '').trim();
        return { text, commits, ...(fact ? { fact } : {}) };
      }),
  };
}

/** The commit a short or full name points to among `commits` (Map full sha → commit), or null. */
export function commitOf(commits, name) {
  if (!name) return null;
  if (commits.has(name)) return commits.get(name);
  const hits = [...commits.values()].filter((c) => c.sha.startsWith(name));
  return hits.length === 1 ? hits[0] : null;
}

/**
 * The entry's problems, one line each: empty when it may be written. `commits` are the
 * release's (Map sha → { sha, short, date, subject, body, added: [lines], internal }).
 */
export function checkEntry(e, { release, commits, factSections, maxChanges, writtenReleases = [] }) {
  const errors = [];
  if (!release) return [`there is no release "${e.release ?? ''}" without an entry: \`discovery-harness changes\` lists them`];
  if (writtenReleases.includes(release.name)) errors.push(`${release.name} has an entry already`);
  if (!e.changes?.length) errors.push('"What changed" holds no change: a release with nothing a buyer notices gets no entry');
  if ((e.changes?.length ?? 0) > maxChanges) errors.push(`${e.changes.length} changes, more than an entry takes (${maxChanges}): keep those a buyer notices most`);
  for (const c of e.changes || []) {
    const label = `change "${(c.text || '').slice(0, 50)}${(c.text || '').length > 50 ? '…' : ''}"`;
    if (!c.text?.trim()) errors.push('a change has no text');
    if (!c.commits?.length) {
      errors.push(`${label}: it names no commit of the release`);
      continue;
    }
    const found = [];
    for (const name of c.commits) {
      const k = commitOf(commits, name);
      if (!k) errors.push(`${label}: ${name} is not a commit of ${release.name}`);
      else if (k.internal) errors.push(`${label}: ${k.short} ("${k.subject}") changes no code a buyer uses (tests, dependencies, tooling or docs only)`);
      else found.push(k);
    }
    let factText = '';
    if (c.fact) {
      const sec = factSection(c.fact, factSections);
      if (!sec) errors.push(`${label}: the product record has no section "${c.fact}"`);
      else factText = factSections[sec];
    }
    const allowed = new Set([...numbersIn(release.name), ...numbersIn(factText), ...found.flatMap((k) => numbersIn([k.subject, k.body, ...k.added].join('\n')))]);
    for (const n of numbersIn(c.text)) if (!allowed.has(n)) errors.push(`${label}: ${n} is in none of its commits${c.fact ? ' nor in its fact' : ''}`);
    if (hasRating(c.text) || hasQuote(c.text)) errors.push(`${label}: a changelog states what changed, not a rating or a quote`);
    const sup = (c.text || '').match(new RegExp(SUPERLATIVE.source, 'gi'));
    if (sup) errors.push(`${label}: "${sup[0]}" ranks the product, which a changelog does not`);
  }
  return errors;
}
