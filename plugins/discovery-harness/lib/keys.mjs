/**
 * The owner's secrets for one project, outside every repository, in the project's
 * user-state folder (lib/projectRoot.mjs → userStateDir):
 *
 *   ~/.cache/discovery-harness/<project>/keys.env             the AI assistants' API keys, and the scheduler's
 *   ~/.cache/discovery-harness/<project>/search-console.json  the Google service account's key file
 *
 * keys.env holds `NAME=value` lines; `#` starts a comment; a value may be quoted. The
 * dispatcher reads it and gives each key it holds to every tool it starts, unless the
 * environment already sets that key (the environment wins). `doctor` makes the file,
 * empty and readable by its owner alone, where there is none. Nothing in the plugin
 * prints a key's value, and Claude never reads either file: it asks `doctor`.
 */
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { ASSISTANTS, SCHEDULERS } from './defaults.mjs';

export const KEYS_FILE = 'keys.env';
export const SEARCH_CONSOLE_FILE = 'search-console.json';

const WHERE = {
  OPENAI_API_KEY: 'platform.openai.com → API keys',
  PERPLEXITY_API_KEY: 'perplexity.ai → Settings → API',
  ANTHROPIC_API_KEY: 'platform.claude.com → API keys',
  GEMINI_API_KEY: 'aistudio.google.com → Get API key',
};

/** Each key's name, with what it is for and where the owner gets it: the assistants', then the schedulers'. */
export const KEYS = Object.fromEntries([
  ...Object.values(ASSISTANTS).map((a) => [a.key, { label: a.label, use: `asked through ${a.api}`, where: WHERE[a.key] }]),
  ...Object.values(SCHEDULERS).map((s) => [s.key, { label: s.label, use: `optional: ${s.api}`, where: s.where }]),
]);

export function keysFile(userStateDir) {
  return join(userStateDir, KEYS_FILE);
}

/** The service account's key file: SEARCH_CONSOLE_KEY_FILE where set, else the user-state folder's. */
export function searchConsoleKeyFile(userStateDir, env = process.env) {
  const own = env.SEARCH_CONSOLE_KEY_FILE;
  return own && own.trim() ? own.trim() : join(userStateDir, SEARCH_CONSOLE_FILE);
}

/** `NAME=value` lines as an object; blank values are left out. */
export function parseKeys(text) {
  const out = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    let value = m[2].trim();
    if (/^(["']).*\1$/.test(value)) value = value.slice(1, -1);
    else value = value.replace(/\s+#.*$/, '');
    if (value) out[m[1]] = value;
  }
  return out;
}

/**
 * The environment with the key file's keys added where the environment has none.
 * Returns { env, from }: `from[name]` is 'environment', 'keys file' or absent.
 */
export function withKeys(env, userStateDir, read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : null)) {
  let fileKeys = {};
  if (userStateDir) {
    try {
      const text = read(keysFile(userStateDir));
      if (text) fileKeys = parseKeys(text);
    } catch {
      // an unreadable key file holds no key
    }
  }
  const out = { ...env };
  const from = {};
  for (const name of Object.keys(KEYS)) {
    if ((env[name] || '').trim()) from[name] = 'environment';
    else if (fileKeys[name]) {
      out[name] = fileKeys[name];
      from[name] = 'keys file';
    }
  }
  return { env: out, from };
}

/** The file's text when it is made: every key named, none filled. */
export function keysTemplate() {
  const lines = [
    '# discovery-harness: the AI assistants\' API keys, for this project only.',
    '# Paste each key after its =, save, and tell Claude it is done. Leave a line empty',
    '# to leave that assistant out of the weekly check, or the scheduler unused.',
    '# Claude never reads this file; `discovery-harness doctor` says which keys are set.',
    '',
  ];
  for (const [name, k] of Object.entries(KEYS)) lines.push(`# ${k.label}, ${k.use} (${k.where})`, `${name}=`, '');
  return lines.join('\n');
}

/** Makes the key file, empty and readable by its owner only, where there is none. Returns whether it made it. */
export function ensureKeysFile(userStateDir) {
  const path = keysFile(userStateDir);
  if (existsSync(path)) return false;
  mkdirSync(userStateDir, { recursive: true, mode: 0o700 });
  writeFileSync(path, keysTemplate(), { mode: 0o600 });
  chmodSync(path, 0o600);
  return true;
}

/**
 * The service account's key file, checked without printing a secret:
 * { path, state: 'missing' | 'unreadable' | 'invalid' | 'ok', clientEmail? }.
 * The address is not a secret: the owner adds it as a user in Search Console.
 */
export function searchConsoleKeyStatus(userStateDir, env = process.env, read = (p) => readFileSync(p, 'utf8')) {
  const path = searchConsoleKeyFile(userStateDir, env);
  if (!existsSync(path)) return { path, state: 'missing' };
  let json;
  try {
    json = JSON.parse(read(path));
  } catch {
    return { path, state: 'unreadable' };
  }
  if (json?.type !== 'service_account' || typeof json.client_email !== 'string' || typeof json.private_key !== 'string') {
    return { path, state: 'invalid' };
  }
  return { path, state: 'ok', clientEmail: json.client_email };
}
