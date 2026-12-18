/**
 * What every tool's CLI shares: the plugin root, its arguments read by one small
 * parser, its settings loaded, and its errors printed as one line.
 */
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadConfig } from './config.mjs';
import { HarnessError, UsageError } from './errors.mjs';

export const PLUGIN_ROOT = process.env.DISCOVERY_HARNESS_PLUGIN_ROOT || resolve(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Parses `--flag`, `--flag value` and `--flag=value`. `spec` maps each flag to
 * 'bool' or 'string'; anything else is a UsageError. Returns { flags, positional }.
 */
export function parseFlags(argv, spec) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) {
      positional.push(a);
      continue;
    }
    const eq = a.indexOf('=');
    const name = (eq > 0 ? a.slice(2, eq) : a.slice(2)).trim();
    if (!(name in spec)) throw new UsageError(`unknown option --${name} (takes ${Object.keys(spec).map((k) => `--${k}`).join(', ') || 'none'})`);
    if (spec[name] === 'bool') {
      if (eq > 0) throw new UsageError(`--${name} takes no value`);
      flags[name] = true;
    } else {
      const v = eq > 0 ? a.slice(eq + 1) : argv[++i];
      if (v === undefined || v === '') throw new UsageError(`--${name} needs a value`);
      if (spec[name] === 'list') (flags[name] ||= []).push(v);
      else flags[name] = v;
    }
  }
  return { flags, positional };
}

/** The resolved settings of the project the tool runs in. */
export function config(env = process.env) {
  return loadConfig({ cwd: process.cwd(), env, pluginRoot: PLUGIN_ROOT });
}

/** Runs a tool's main (which returns an exit code) and prints a HarnessError as one line. */
export function runMain(name, main) {
  Promise.resolve()
    .then(main)
    .then(
      (code) => {
        process.exitCode = code ?? 0;
      },
      (err) => {
        if (err instanceof HarnessError) {
          process.stderr.write(`${name}: ${err.message}\n`);
          for (const d of err.details) process.stderr.write(`  ${d}\n`);
          process.exitCode = err.exitCode;
        } else {
          process.stderr.write(`${err.stack || err}\n`);
          process.exitCode = 1;
        }
      },
    );
}

/** Today's date, or DISCOVERY_HARNESS_TODAY where set (the tests fix the date with it). */
export function todayFrom(env = process.env) {
  const t = env.DISCOVERY_HARNESS_TODAY;
  if (t && /^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
  return new Date().toISOString().slice(0, 10);
}
