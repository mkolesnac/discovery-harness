/**
 * The app's history as git holds it (part 6), the changelog entries on disk and the
 * screenshots waiting for their branch: shared by `changes`, `brief`, `brief-check` and
 * `report`.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

import { resolveApp, resolveSite } from '../../lib/config.mjs';
import { addedByFile, diffOf, fileKind, likelyInternal, parseEntry, userStrings, VERSION_TAG } from '../../lib/change.mjs';
import { DEFAULTS } from '../../lib/defaults.mjs';
import { HarnessError } from '../../lib/errors.mjs';

const git = (args, cwd) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 }).trimEnd();

/**
 * The app's repository: { dir (the app's folder), top (its repository's root), paths
 * (the pathspecs its commits are read with: the app's folder, less the site's folder and
 * the plugin's own records where they sit inside it) }. Throws where the settings name
 * no app or it is not in a git repository.
 */
export function appRepo(cfg) {
  const dir = resolveApp(cfg);
  if (!dir) throw new HarnessError('the settings name no app source (appRoot): the weekly run asks where it is');
  if (!existsSync(dir)) throw new HarnessError(`the app's source folder ${dir} is not there`);
  let top;
  try {
    top = git(['rev-parse', '--show-toplevel'], dir);
  } catch {
    throw new HarnessError(`the app's source folder ${dir} is not in a git repository`);
  }
  const inside = (p) => p !== dir && (p + sep).startsWith(dir + sep);
  const paths = [relative(top, dir) || '.'];
  const site = resolveSite(cfg).root;
  for (const p of [site, resolve(cfg.projectRoot, 'discovery'), resolve(cfg.projectRoot, '.discovery-harness')]) {
    if (p && inside(p) && (p + sep).startsWith(top + sep)) paths.push(`:(exclude)${relative(top, p)}`);
  }
  return { dir, top, paths };
}

/** The version tags HEAD holds, in version order: [{ name, date }] (when it was tagged: an annotated tag's date, else its commit's). */
export function versionTags(repo) {
  const rows = git(['for-each-ref', '--merged', 'HEAD', '--format=%(refname:short)%09%(creatordate:short)%09%(creatordate:unix)', 'refs/tags'], repo.top).split('\n').filter(Boolean);
  return rows
    .map((r) => {
      const [name, date, ts] = r.split('\t');
      return { name, date, ts: Number(ts) };
    })
    .filter((t) => VERSION_TAG.test(t.name))
    .sort((a, b) => a.name.replace(/^v/, '').localeCompare(b.name.replace(/^v/, ''), undefined, { numeric: true }) || a.ts - b.ts)
    .map(({ name, date }) => ({ name, date }));
}

const SEP = '\x1f';
const END = '\x1e';

function parseLog(out) {
  return out
    .split(END)
    .map((r) => r.replace(/^\n+/, ''))
    .filter(Boolean)
    .map((r) => {
      const [sha, short, date, subject, body] = r.split(SEP);
      return { sha, short, date, subject, body: (body || '').trim() };
    });
}

/** One commit in full: its files, what it adds, the words a user may read, a trimmed diff. */
export function detail(repo, c, maxDiff = DEFAULTS.changeDiffChars) {
  const diff = git(['show', '--format=', '--unified=1', '--no-color', '--no-ext-diff', c.sha, '--', ...repo.paths], repo.top);
  const added = addedByFile(diff);
  const numstat = git(['show', '--format=', '--numstat', c.sha, '--', ...repo.paths], repo.top);
  const files = numstat
    .split('\n')
    .filter(Boolean)
    .map((l) => {
      const [a, r, ...p] = l.split('\t');
      const path = p.join('\t');
      return { path, added: a === '-' ? null : Number(a), removed: r === '-' ? null : Number(r), kind: fileKind(path, added.get(path) || []) };
    });
  const code = new Set(files.filter((f) => f.kind === 'code').map((f) => f.path));
  const codeAdded = [...added].filter(([p]) => code.has(p)).flatMap(([, l]) => l);
  return {
    ...c,
    files,
    internal: likelyInternal(c.subject, files),
    strings: userStrings(codeAdded),
    added: codeAdded,
    diff: diffOf(diff, (p) => code.has(p), maxDiff),
  };
}

/**
 * The commits of a release (lib/change.mjs → pendingReleases), newest first, at most
 * `max`, in full: { commits, more }.
 */
export function releaseCommits(repo, release, max = DEFAULTS.changeMaxCommits) {
  const fmt = `--format=%H${SEP}%h${SEP}%as${SEP}%s${SEP}%b${END}`;
  const range = release.tag ? [release.from ? `refs/tags/${release.from}..refs/tags/${release.to}` : `refs/tags/${release.to}`] : ['HEAD', `--since=${release.since}T00:00:00`, `--until=${release.until}T23:59:59`];
  const all = parseLog(git(['log', '--no-merges', fmt, ...range, '--', ...repo.paths], repo.top));
  return { commits: all.slice(0, max).map((c) => detail(repo, c)), more: Math.max(0, all.length - max) };
}

/**
 * Commits named in claims, as a Map (sha → commit in full), for `brief write` and
 * `brief-check`: each one HEAD of the app holds. A name that is no such commit is left out
 * (the check then says so).
 */
export function commitsNamed(cfg, names) {
  const out = new Map();
  if (!names.length) return out;
  const repo = appRepo(cfg);
  for (const name of new Set(names)) {
    try {
      const [c] = parseLog(git(['log', '-1', `--format=%H${SEP}%h${SEP}%as${SEP}%s${SEP}%b${END}`, `${name}^{commit}`], repo.top));
      git(['merge-base', '--is-ancestor', c.sha, 'HEAD'], repo.top);
      out.set(c.sha, detail(repo, c));
    } catch {
      // not a commit of the app's history: the check names it
    }
  }
  return out;
}

/** The app's HEAD commit, and whether it holds a commit. */
export function appHead(repo) {
  return git(['rev-parse', 'HEAD'], repo.top);
}

export function holds(repo, sha, head = 'HEAD') {
  try {
    git(['merge-base', '--is-ancestor', sha, head], repo.top);
    return true;
  } catch {
    return false;
  }
}

export function changelogDir(projectRoot) {
  return resolve(projectRoot, DEFAULTS.changelogPath);
}

/** Every changelog entry of the project: [{ slug, path, …parsed }], oldest first. */
export function listEntries(projectRoot) {
  const dir = changelogDir(projectRoot);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((n) => n.endsWith('.md'))
    .map((n) => ({ slug: n.slice(0, -3), path: join(dir, n), ...parseEntry(readFileSync(join(dir, n), 'utf8')) }))
    .sort((a, b) => (a.released ?? '').localeCompare(b.released ?? '') || a.slug.localeCompare(b.slug));
}

/** Where an article's screenshots wait for their branch: <state>/screenshots/<brief slug>/. */
export function screenshotsDir(stateDir, slug) {
  return join(stateDir, DEFAULTS.screenshotsPath, slug);
}

/** A screenshot taken: its record ({ name, url, path, commit, appHead, takenAt, browser }) and PNG, or null. */
export function takenShot(stateDir, slug, name) {
  const dir = screenshotsDir(stateDir, slug);
  const meta = join(dir, `${name.replace(/\.png$/, '')}.json`);
  const png = join(dir, name);
  if (!existsSync(meta) || !existsSync(png)) return null;
  return { ...JSON.parse(readFileSync(meta, 'utf8')), file: png };
}

/** The branch an entry or an article goes on. */
export const changeBranch = (slug, date) => `discovery/change-${slug}-${date}`;
