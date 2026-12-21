/**
 * Shared test helpers: a throwaway copy of the Wordbill fixture project in its own git
 * repository, an environment that answers every network call from the recordings and
 * a way to run the dispatcher in it.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { projectContext } from '../lib/projectRoot.mjs';

export const PLUGIN_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const FIXTURE = join(PLUGIN_ROOT, 'tests', 'fixtures', 'wordbill');
export const BIN = join(PLUGIN_ROOT, 'bin', 'discovery-harness');
/** The fixture's day: a Thursday of 2026-W51, so 2026-W50 is the newest final search week. */
export const TODAY = '2026-12-17';

/** A draft of the fixture brief's page that says what the page exists for: its "only" line and what it adds. */
export const DRAFT = [
  '# Invoice an agency per word, with a minimum fee',
  '',
  'Multiply the source word count by the per-word rate. When the words times the rate come to less than the minimum fee, the invoice bills the minimum and still shows the word count.',
  '',
  "Wordbill applies each client's per-word rate and minimum fee.",
  '',
].join('\n');

const made = [];

export function tempDir(prefix = 'dsh-test-') {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  made.push(dir);
  return dir;
}

export function cleanup() {
  while (made.length) rmSync(made.pop(), { recursive: true, force: true });
}

export function git(args, cwd) {
  return execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

/**
 * A git repository holding the fixture project (or only its records with
 * `settings: false`), a home folder of its own, and the environment the tools run with:
 * recordings for the network, the fixture's day, and every
 * key set (the assistants' and Buffer's) unless `keys: false`. With `searchConsole` (the default) a freshly made
 * service-account key file is in place.
 */
export function makeProject({ settings = true, questions = true, keys = true, searchConsole = true } = {}) {
  const dir = tempDir('dsh-repo-');
  git(['init', '-q', '-b', 'main'], dir);
  cpSync(join(FIXTURE, 'project'), dir, { recursive: true });
  if (!settings) rmSync(join(dir, 'discovery-harness.json'));
  if (!questions) rmSync(join(dir, 'discovery'), { recursive: true });
  git(['add', '-A'], dir);
  git(['commit', '-q', '-m', 'The Wordbill site', '--date', '2026-12-08T10:00:00'], dir);
  const home = tempDir('dsh-home-');
  const env = {
    PATH: process.env.PATH,
    HOME: home,
    DISCOVERY_HARNESS_REPLAY: join(FIXTURE, 'recordings'),
    DISCOVERY_HARNESS_TODAY: TODAY,
    GIT_AUTHOR_NAME: 'Test',
    GIT_AUTHOR_EMAIL: 'test@example.com',
    GIT_COMMITTER_NAME: 'Test',
    GIT_COMMITTER_EMAIL: 'test@example.com',
    ...(keys ? { OPENAI_API_KEY: 'test-openai', PERPLEXITY_API_KEY: 'test-perplexity', ANTHROPIC_API_KEY: 'test-anthropic', GEMINI_API_KEY: 'test-gemini', BUFFER_API_KEY: 'test-buffer' } : {}),
  };
  const ctx = projectContext(dir, env);
  if (searchConsole) writeServiceAccount(ctx.userStateDir);
  return { dir, env, ctx };
}

/** An invented service account's key file, its key made on the spot. */
export function writeServiceAccount(userStateDir) {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  mkdirSync(userStateDir, { recursive: true });
  const path = join(userStateDir, 'search-console.json');
  writeFileSync(
    path,
    JSON.stringify({ type: 'service_account', project_id: 'wordbill-fixture', client_email: 'discovery@wordbill-fixture.iam.gserviceaccount.example', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }),
  );
  return path;
}

/** Runs the dispatcher: { status, stdout, stderr }. */
export function run(args, { cwd, env, input } = {}) {
  const r = spawnSync(process.execPath, [BIN, ...args], { cwd, env, input, encoding: 'utf8' });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}
