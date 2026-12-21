/**
 * The settings file, discovery-harness.json at the project root: read, checked against
 * schema/discovery-harness.schema.json, and resolved with where the project's state,
 * history and secrets are (lib/projectRoot.mjs) and whether each secret is set
 * (lib/keys.mjs, never a value).
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { ASSISTANTS, DEFAULTS, SCHEDULERS } from './defaults.mjs';
import { HarnessError } from './errors.mjs';
import { searchConsoleKeyFile, searchConsoleKeyStatus } from './keys.mjs';
import { projectContext } from './projectRoot.mjs';
import { unsupportedKeywords, validate } from './schemaCheck.mjs';

export function schemaPath(pluginRoot) {
  return join(pluginRoot, 'schema', 'discovery-harness.schema.json');
}

export function loadSchema(pluginRoot) {
  const schema = JSON.parse(readFileSync(schemaPath(pluginRoot), 'utf8'));
  const unsupported = unsupportedKeywords(schema);
  if (unsupported.length) throw new Error(`schema uses keywords the checker does not support: ${unsupported.join(', ')}`);
  return schema;
}

/** The settings' problems, one line each, empty when the settings are valid. */
export function checkSettingsValue(value, schema) {
  return validate(value, schema).map((e) => `${e.path}: ${e.message}`);
}

/**
 * The settings file's state: { state: 'missing' | 'unreadable' | 'invalid' | 'ok', settings?, errors }.
 */
export function readSettings(settingsPath, pluginRoot) {
  if (!existsSync(settingsPath)) return { state: 'missing', errors: [] };
  let value;
  try {
    value = JSON.parse(readFileSync(settingsPath, 'utf8'));
  } catch (err) {
    return { state: 'unreadable', errors: [err.message] };
  }
  const errors = checkSettingsValue(value, loadSchema(pluginRoot));
  return errors.length ? { state: 'invalid', settings: value, errors } : { state: 'ok', settings: value, errors };
}

/** Which assistants have a key in `env` (the dispatcher filled it from the key file). */
export function keysSet(env) {
  return Object.fromEntries(Object.entries(ASSISTANTS).map(([name, a]) => [name, (env[a.key] || '').trim() !== '']));
}

/** Which schedulers have a key in `env`. */
export function schedulerKeysSet(env) {
  return Object.fromEntries(Object.entries(SCHEDULERS).map(([name, s]) => [name, (env[s.key] || '').trim() !== '']));
}

/**
 * The resolved settings, for `config show` and every tool. Throws a HarnessError when
 * the file is missing or invalid: setup writes it.
 */
export function loadConfig({ cwd = process.cwd(), env = process.env, pluginRoot }) {
  const ctx = projectContext(cwd, env);
  const got = readSettings(ctx.settingsPath, pluginRoot);
  if (got.state === 'missing') throw new HarnessError('this project has no discovery-harness.json yet: /discovery-harness:weekly sets it up', { exitCode: 3 });
  if (got.state !== 'ok') throw new HarnessError(`discovery-harness.json is ${got.state}; setup writes it again:`, { details: got.errors });
  const s = got.settings;
  const searchConsoleKey = searchConsoleKeyStatus(ctx.userStateDir, env);
  return {
    ...ctx,
    ...s,
    questionsPath: resolve(ctx.projectRoot, s.questions),
    searchConsoleKey,
    /** Whether search data can be read: a property is set and its key file is in place. */
    searchConnected: !!s.searchConsole.property && searchConsoleKey.state === 'ok',
    searchConsoleKeyPath: searchConsoleKeyFile(ctx.userStateDir, env),
    keysSet: keysSet(env),
    /** The scheduler approved post drafts go to ("none" where a file written before the key existed names none). */
    scheduler: s.scheduler ?? 'none',
    schedulerKeysSet: schedulerKeysSet(env),
    defaults: DEFAULTS,
  };
}

/**
 * Where the product record and the site's source are: { root (the site's folder, or
 * null), facts (the product record) }.
 */
export function resolveSite(config) {
  return {
    root: config.siteRoot ? resolve(config.projectRoot, config.siteRoot) : null,
    facts: resolve(config.projectRoot, config.productRecord),
  };
}

/** Where the app's own source is (part 6): an absolute folder, or null where the settings name none. */
export function resolveApp(config) {
  return config.appRoot ? resolve(config.projectRoot, config.appRoot) : null;
}
