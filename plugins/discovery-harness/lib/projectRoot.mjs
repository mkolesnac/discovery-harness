/**
 * The project a discovery-harness command runs in, found from the working directory:
 *
 * - the project root is `git rev-parse --show-toplevel` (a worktree's own root inside a
 *   worktree), and holds the settings file, discovery-harness.json;
 * - the main tree is the parent of the git common dir, so a worktree finds the main
 *   tree's state;
 * - project state (the measurement history) lives under <main tree>/.discovery-harness/,
 *   which git ignores through the clone's .git/info/exclude;
 * - user state and secrets live under ~/.cache/discovery-harness/<project slug>/, outside
 *   every repository.
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';

import { HarnessError } from './errors.mjs';

export const SETTINGS_FILE = 'discovery-harness.json';
export const STATE_DIR = '.discovery-harness';

function git(args, cwd) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function real(path) {
  try {
    return realpathSync(path);
  } catch {
    return resolve(path);
  }
}

/** The project root of `cwd`; throws a HarnessError outside a git repository. */
export function projectRoot(cwd = process.cwd()) {
  try {
    return real(git(['rev-parse', '--show-toplevel'], cwd));
  } catch (err) {
    if (err.code === 'ENOENT' && err.syscall?.startsWith('spawn')) {
      throw new HarnessError('git is not on PATH; discovery-harness finds the project with `git rev-parse --show-toplevel`');
    }
    throw new HarnessError(`not inside a git repository (${real(cwd)}): run it from the site's project`);
  }
}

/** The main tree of `cwd` (the same as the project root outside a worktree). */
export function mainTree(cwd = process.cwd()) {
  projectRoot(cwd);
  return real(dirname(git(['rev-parse', '--path-format=absolute', '--git-common-dir'], cwd)));
}

/** A file-system-safe name for the project: the main tree's folder name. */
export function projectSlug(main) {
  const slug = basename(main)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'project';
}

/** The user-state folder of a project: ~/.cache/discovery-harness/<slug>/ (XDG_CACHE_HOME where set). */
export function userStateDir(slug, env = process.env) {
  const cache = env.XDG_CACHE_HOME && env.XDG_CACHE_HOME.trim() ? env.XDG_CACHE_HOME : join(env.HOME || homedir(), '.cache');
  return join(cache, 'discovery-harness', slug);
}

/** Everything a command needs to know about where it runs. */
export function projectContext(cwd = process.cwd(), env = process.env) {
  const root = projectRoot(cwd);
  const main = mainTree(cwd);
  const slug = projectSlug(main);
  const stateDir = join(main, STATE_DIR);
  return {
    projectRoot: root,
    mainTree: main,
    settingsPath: join(root, SETTINGS_FILE),
    stateDir,
    historyDir: join(stateDir, 'history'),
    projectSlug: slug,
    userStateDir: userStateDir(slug, env),
  };
}

/**
 * Has git ignore the state folder in this clone (its .git/info/exclude), so the
 * measurement history is never committed. Returns whether it added the line.
 */
export function excludeStateDir(cwd = process.cwd()) {
  const common = git(['rev-parse', '--path-format=absolute', '--git-common-dir'], cwd);
  const file = join(common, 'info', 'exclude');
  const line = `/${STATE_DIR}/`;
  const text = existsSync(file) ? readFileSync(file, 'utf8') : '';
  if (text.split('\n').some((l) => l.trim() === line)) return false;
  mkdirSync(dirname(file), { recursive: true });
  appendFileSync(file, `${text && !text.endsWith('\n') ? '\n' : ''}${line}\n`);
  return true;
}
