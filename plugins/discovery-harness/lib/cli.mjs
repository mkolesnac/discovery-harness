/**
 * The dispatcher behind bin/discovery-harness. `route` decides what an argv asks for;
 * `main` does it and returns the exit code.
 *
 * Every command is Claude's: the owner starts the skill, and the skill calls these
 * (docs/settings.md → „The commands").
 *
 *   discovery-harness setup (--dry-run | --yes) [--json] [--set <key>=<value>]…
 *   discovery-harness config show [--json]     check the settings, print them resolved
 *   discovery-harness docs path <name>
 *   discovery-harness doctor                   (makes the empty key file where there is none)
 *   discovery-harness <tool> [args]            one row of lib/tools.mjs each
 *   discovery-harness <tool> --help            the tool's header comment
 *   discovery-harness help
 *
 * Exit codes: 0 done · 1 the command failed · 2 used wrongly · 3 no settings file yet ·
 * 127 the tool is not in this copy of the plugin · otherwise the tool's own exit code.
 */
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { constants } from 'node:os';
import { join } from 'node:path';

import { loadConfig, resolveSite } from './config.mjs';
import { docPath } from './docs.mjs';
import { formatDoctor, runDoctor } from './doctor.mjs';
import { HarnessError, UsageError } from './errors.mjs';
import { ensureKeysFile, withKeys } from './keys.mjs';
import { excludeStateDir, projectContext } from './projectRoot.mjs';
import { runSetup } from './setup.mjs';
import { TOOLS } from './tools.mjs';

export const BUILTINS = ['setup', 'config', 'docs', 'doctor', 'help'];

export function usage(pluginRoot, tools = TOOLS) {
  const width = Math.max(12, ...tools.map((t) => t.name.length));
  return [
    'usage: discovery-harness <command> [args]',
    '',
    '  setup (--dry-run | --yes) [--json] [--set <key>=<value>]…',
    '                 detect the settings (--dry-run), or write discovery-harness.json (--yes)',
    '  config show [--json]',
    '                 check the settings, then print them resolved',
    '  docs path <name>  the absolute path of a plugin doc (weekly, settings)',
    '  doctor         check the prerequisites and secrets, and say what is degraded without each',
    '  help           this text',
    '',
    'tools:',
    ...tools.map((t) => `  ${t.name.padEnd(width)}  ${t.summary}`),
    '',
    `plugin root: ${pluginRoot}`,
  ].join('\n');
}

export function route(argv, tools = TOOLS) {
  const [name, ...args] = argv;
  if (name === undefined) return { kind: 'help', exitCode: 2 };
  if (name === 'help' || name === '--help' || name === '-h') return { kind: 'help', exitCode: 0 };
  if (BUILTINS.includes(name)) return { kind: 'builtin', command: name, args };
  const tool = tools.find((t) => t.name === name);
  if (tool && args.length === 1 && (args[0] === '--help' || args[0] === '-h')) return { kind: 'toolHelp', tool };
  if (tool) return { kind: 'tool', tool, args };
  return { kind: 'unknown', name };
}

/** A tool's help: the comment block at the head of its program, markers stripped. */
export function toolHeader(source) {
  const lines = source.split('\n');
  let i = lines[0]?.startsWith('#!') ? 1 : 0;
  const out = [];
  if (lines[i]?.trim().startsWith('/**')) {
    for (i += 1; i < lines.length && !lines[i].trim().startsWith('*/'); i++) out.push(lines[i].replace(/^\s*\* ?/, ''));
  }
  return out.join('\n').trim();
}

/** The settings resolved for `config show`: the file, the folders and the secrets' state. */
export function showConfig(io) {
  const config = loadConfig({ cwd: io.cwd, env: io.env, pluginRoot: io.pluginRoot });
  const warnings = [];
  if (!existsSync(resolveSite(config).facts)) warnings.push('there is no product record yet: the weekly run drafts it with you');
  if (config.searchConsoleKey.state !== 'ok') warnings.push(`the Search Console key file is ${config.searchConsoleKey.state}: searches and index status are not measured`);
  for (const a of config.assistants) if (!config.keysSet[a]) warnings.push(`${a} is in the settings but has no key: it is left out of the AI check`);
  return { config, warnings };
}

function configCommand(args, io) {
  const [sub, ...rest] = args;
  if (sub !== 'show') throw new UsageError(`config: unknown subcommand "${sub ?? ''}" (show)`);
  const json = rest.includes('--json');
  const bad = rest.filter((a) => a !== '--json');
  if (bad.length) throw new UsageError(`config show: unknown argument "${bad[0]}" (takes --json)`);
  try {
    if (excludeStateDir(io.cwd)) io.err('discovery-harness: git now ignores .discovery-harness/ in this clone');
  } catch {
    // not a git clone: the load below says so
  }
  const { config, warnings } = showConfig(io);
  for (const w of warnings) io.err(`discovery-harness: warning: ${w}`);
  if (json) io.out(JSON.stringify(config, null, 2));
  else io.out(flatten(config).join('\n'));
  return 0;
}

/** `a.b.c = value` lines. */
export function flatten(value, prefix = '') {
  if (value === null || typeof value !== 'object' || (Array.isArray(value) && value.every((v) => typeof v !== 'object'))) {
    return [`${prefix} = ${JSON.stringify(value)}`];
  }
  return Object.entries(value).flatMap(([k, v]) => flatten(v, prefix ? `${prefix}.${k}` : k));
}

function docsCommand(args, io) {
  const [sub, ...rest] = args;
  if (sub !== 'path' || rest.length !== 1) throw new UsageError('usage: discovery-harness docs path <name>');
  io.out(docPath(io.pluginRoot, rest[0]));
  return 0;
}

function doctorCommand(args, io) {
  if (args.length) throw new UsageError('doctor takes no arguments');
  let ctx = null;
  try {
    ctx = projectContext(io.cwd, io.env);
  } catch {
    // outside a git repository: the checks say so
  }
  const madeKeysFile = ctx ? ensureKeysFile(ctx.userStateDir) : false;
  const { lines, exitCode } = formatDoctor(runDoctor({ ctx, env: io.env, pluginRoot: io.pluginRoot, keysFrom: io.keysFrom ?? {}, madeKeysFile }));
  io.out(lines.join('\n'));
  return exitCode;
}

export function toolCommand(tool, args, pluginRoot) {
  const program = join(pluginRoot, tool.path);
  if (!existsSync(program)) throw new HarnessError(`${tool.name}: ${tool.path} is not in this copy of the plugin`, { exitCode: 127 });
  if (tool.run === 'node') return { cmd: process.execPath, args: [program, ...args] };
  throw new Error(`tool table: ${tool.name} has an unknown run kind "${tool.run}"`);
}

export function runTool(tool, args, { pluginRoot, cwd = process.cwd(), env = process.env, stdio = 'inherit' }) {
  const { cmd, args: argv } = toolCommand(tool, args, pluginRoot);
  return new Promise((resolveCode, reject) => {
    const child = spawn(cmd, argv, { cwd, env: { ...env, DISCOVERY_HARNESS_PLUGIN_ROOT: pluginRoot }, stdio });
    const ignore = () => {};
    const forward = (sig) => child.kill(sig);
    process.on('SIGINT', ignore);
    process.on('SIGTERM', forward);
    const done = () => {
      process.off('SIGINT', ignore);
      process.off('SIGTERM', forward);
    };
    child.on('error', (err) => {
      done();
      reject(new HarnessError(`${tool.name}: could not start ${cmd}: ${err.message}`));
    });
    child.on('close', (code, signal) => {
      done();
      resolveCode(code ?? 128 + (constants.signals[signal] || 0));
    });
  });
}

/** The user-state folder of the project `cwd` is in, or null outside one. */
function userStateDirOf(cwd, env) {
  try {
    return projectContext(cwd, env).userStateDir;
  } catch {
    return null;
  }
}

export async function main(argv, io) {
  const ctx = {
    cwd: process.cwd(),
    env: process.env,
    out: (s) => process.stdout.write(`${s}\n`),
    err: (s) => process.stderr.write(`${s}\n`),
    tools: TOOLS,
    ...io,
  };
  const keys = withKeys(ctx.env, userStateDirOf(ctx.cwd, ctx.env));
  ctx.keysFrom = keys.from;
  ctx.env = keys.env;
  const r = route(argv, ctx.tools);
  try {
    if (r.kind === 'help') {
      (r.exitCode === 0 ? ctx.out : ctx.err)(usage(ctx.pluginRoot, ctx.tools));
      return r.exitCode;
    }
    if (r.kind === 'unknown') throw new UsageError(`unknown command "${r.name}" (run \`discovery-harness help\` for the list)`);
    if (r.kind === 'toolHelp') {
      const file = join(ctx.pluginRoot, r.tool.path);
      if (!existsSync(file)) throw new HarnessError(`${r.tool.name}: ${r.tool.path} is not in this copy of the plugin`, { exitCode: 127 });
      ctx.out(toolHeader(readFileSync(file, 'utf8')) || r.tool.summary);
      return 0;
    }
    if (r.kind === 'tool') return await runTool(r.tool, r.args, { pluginRoot: ctx.pluginRoot, cwd: ctx.cwd, env: ctx.env, stdio: ctx.stdio });
    if (r.command === 'setup') return await runSetup(r.args, ctx);
    if (r.command === 'config') return configCommand(r.args, ctx);
    if (r.command === 'docs') return docsCommand(r.args, ctx);
    if (r.command === 'doctor') return doctorCommand(r.args, ctx);
    throw new Error(`unrouted command ${r.command}`);
  } catch (err) {
    if (err instanceof HarnessError) {
      ctx.err(`discovery-harness: ${err.message}`);
      for (const d of err.details) ctx.err(`  ${d}`);
      return err.exitCode;
    }
    throw err;
  }
}
