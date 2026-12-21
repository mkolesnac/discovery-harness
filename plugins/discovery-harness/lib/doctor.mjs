/**
 * `discovery-harness doctor`: what this machine and project have, one line each with
 * what the weekly run loses without it. It makes the empty key file where there is
 * none, and says of each secret only whether it is set, never its value.
 *
 * Each check is { name, state: 'ok' | 'missing' | 'degraded', detail }. The exit code
 * is 1 when something the run cannot do without is missing (Node, git, the settings),
 * else 0.
 */
import { execFileSync } from 'node:child_process';

import { findBrowser } from './app.mjs';
import { readSettings } from './config.mjs';
import { ASSISTANTS, SCHEDULERS } from './defaults.mjs';
import { keysFile, searchConsoleKeyStatus } from './keys.mjs';

const REQUIRED = new Set(['node', 'git', 'settings']);

export function nodeCheck(version = process.versions.node) {
  const major = Number(version.split('.')[0]);
  return major >= 24
    ? { name: 'node', state: 'ok', detail: `Node ${version}` }
    : { name: 'node', state: 'missing', detail: `Node ${version}: the plugin needs Node 24 or newer` };
}

function runs(cmd, args, env) {
  try {
    return execFileSync(cmd, args, { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch {
    return null;
  }
}

/** Every check. `ctx` is the project context, or null outside a git repository. */
export function runDoctor({ ctx, env, pluginRoot, keysFrom, madeKeysFile }) {
  const checks = [nodeCheck()];
  checks.push(runs('git', ['--version'], env) ? { name: 'git', state: 'ok', detail: 'git found' } : { name: 'git', state: 'missing', detail: 'git is not on PATH' });
  const browser = findBrowser(env);
  checks.push(
    browser
      ? { name: 'browser', state: 'ok', detail: `${browser.name} takes the screenshots of the app, headless, in a fresh profile` }
      : { name: 'browser', state: 'degraded', detail: 'no Chrome, Chromium, Edge or Brave found: articles about app changes go without screenshots until one is installed' },
  );
  const claude = (env.DISCOVERY_HARNESS_CLAUDE || '').trim();
  checks.push(
    claude || runs('claude', ['--version'], env)
      ? { name: 'claude', state: 'ok', detail: `${claude ? 'the program DISCOVERY_HARNESS_CLAUDE names' : 'the claude CLI'} reads each draft as a blind native reader` }
      : { name: 'claude', state: 'degraded', detail: 'the claude CLI is not on PATH: drafts go out unread by a blind native reader, and the report says so' },
  );
  if (!ctx) {
    checks.push({ name: 'settings', state: 'missing', detail: 'not inside a git repository: run it from the site\'s project' });
    return checks;
  }
  const kf = keysFile(ctx.userStateDir);
  for (const [name, a] of Object.entries(ASSISTANTS)) {
    const from = keysFrom[a.key];
    checks.push(
      from
        ? { name: `key ${a.key}`, state: 'ok', detail: `${a.label} is checked (key from the ${from})` }
        : { name: `key ${a.key}`, state: 'degraded', detail: `${a.label} is left out of the AI check until its key is in ${kf}` },
    );
  }
  if (madeKeysFile) checks.push({ name: 'key file', state: 'ok', detail: `made ${kf}, empty and readable by you alone: paste the keys there` });
  const sc = searchConsoleKeyStatus(ctx.userStateDir, env);
  const scDetail = {
    ok: `Search Console key in place for ${sc.clientEmail}: add that address as a user of the site's property`,
    missing: `no Search Console key file at ${sc.path}: searches and index status are not measured`,
    unreadable: `the file at ${sc.path} is not JSON: save the service account's key file there again`,
    invalid: `the file at ${sc.path} is not a service account's key file`,
  }[sc.state];
  checks.push({ name: 'search console', state: sc.state === 'ok' ? 'ok' : 'degraded', detail: scDetail });
  const st = readSettings(ctx.settingsPath, pluginRoot);
  const chosen = st.state === 'ok' ? st.settings.scheduler ?? 'none' : 'none';
  for (const [name, sch] of Object.entries(SCHEDULERS)) {
    const from = keysFrom[sch.key];
    if (chosen === name) {
      checks.push(
        from
          ? { name: `key ${sch.key}`, state: 'ok', detail: `post drafts you approve go to ${sch.label} as drafts (key from the ${from})` }
          : { name: `key ${sch.key}`, state: 'degraded', detail: `the settings send approved posts to ${sch.label}, but its key is not in ${kf}: you copy each post until it is` },
      );
    } else if (from) checks.push({ name: `key ${sch.key}`, state: 'ok', detail: `a ${sch.label} key is set, but the settings send no post there (setup --set scheduler=${name} turns it on)` });
  }
  checks.push(
    st.state === 'ok'
      ? { name: 'settings', state: 'ok', detail: `settings ok (${ctx.settingsPath})` }
      : { name: 'settings', state: 'missing', detail: `settings ${st.state}: /discovery-harness:weekly sets them up${st.errors.length ? ` (${st.errors[0]})` : ''}` },
  );
  return checks;
}

export function formatDoctor(checks) {
  const mark = { ok: 'ok  ', missing: 'MISS', degraded: 'LESS' };
  const lines = checks.map((c) => `${mark[c.state]}  ${c.name.padEnd(22)} ${c.detail}`);
  const exitCode = checks.some((c) => c.state === 'missing' && REQUIRED.has(c.name)) ? 1 : 0;
  return { lines, exitCode };
}
