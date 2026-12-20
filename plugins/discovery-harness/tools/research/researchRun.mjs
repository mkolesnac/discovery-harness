/**
 * A research run (part 7): every step of an approved protocol, in order, in a fresh
 * attempt folder under the state folder, each recorded as it ran: the command, its exit
 * code, the end of its output, the files it made, the minutes it took, the cost a
 * model call or a command reported, and each public page read as it was that day. Nothing is retried quietly: a failed step is
 * recorded as failed, and the steps that rest on it are recorded as not run.
 *
 *   <state>/research/<slug>/attempt-<n>/run.json   the attempt's record
 *   <state>/research/<slug>/attempt-<n>/work/      where command steps run (a tutorial's folder)
 *   <state>/research/<slug>/attempt-<n>/out/<step>/  what each step made
 *   <state>/research/<slug>/attempt-<n>/shots/<name>.png   the screenshots
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, relative, resolve, sep } from 'node:path';

import { generate } from '../../lib/apis/assistants.mjs';
import { appUrlProblem, findBrowser } from '../../lib/app.mjs';
import { takeScreenshots } from '../../lib/browser.mjs';
import { parseStep } from '../../lib/brief.mjs';
import { resolveApp } from '../../lib/config.mjs';
import { ASSISTANTS, DEFAULTS, modelOf, priceOf } from '../../lib/defaults.mjs';
import { writeJson } from '../../lib/history.mjs';
import { request } from '../../lib/net.mjs';
import { pageText } from '../../lib/sources.mjs';
import { fingerprint, limitsOf, stepKind } from '../../lib/research.mjs';
import { answerFile, costOf, fillSample, PAGE_CHECKS, reportedCost, stoppedBy, tail, worstCost } from '../../lib/run.mjs';

/** The folder a piece's attempts are kept in. */
export function runsDir(stateDir, slug) {
  return join(stateDir, DEFAULTS.researchRunsPath, slug);
}

/** Every attempt of a piece, oldest first: [run.json's record, with its folder]. */
export function listAttempts(stateDir, slug) {
  const dir = runsDir(stateDir, slug);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .map((n) => /^attempt-(\d+)$/.exec(n))
    .filter(Boolean)
    .map((m) => ({ n: Number(m[1]), path: join(dir, m[0], 'run.json') }))
    .filter((a) => existsSync(a.path))
    .sort((a, b) => a.n - b.n)
    .map((a) => ({ ...JSON.parse(readFileSync(a.path, 'utf8')), dir: join(dir, `attempt-${a.n}`) }));
}

/** The files under a folder, with their sizes: [{ path, bytes }], by path. */
export function filesUnder(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  const walk = (d) => {
    for (const n of readdirSync(d).sort()) {
      const full = join(d, n);
      const st = statSync(full);
      if (st.isDirectory()) walk(full);
      else out.push({ path: relative(dir, full).split(sep).join('/'), bytes: st.size });
    }
  };
  walk(dir);
  return out;
}

/** The environment a step's command runs in: the owner's, less the assistants' keys, with where it runs and writes. */
function stepEnv(env, extra) {
  const out = { ...env, ...extra };
  for (const a of Object.values(ASSISTANTS)) delete out[a.key];
  return out;
}

/** Runs one shell command: { exit, stdout, stderr, seconds, timedOut }. */
function runShell(command, { cwd, env, minutes }) {
  return new Promise((resolveRun) => {
    const started = Date.now();
    const child = spawn(command, { cwd, env, shell: true, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const cap = 4 * DEFAULTS.researchOutputChars;
    child.stdout.on('data', (d) => (stdout = (stdout + d).slice(-cap)));
    child.stderr.on('data', (d) => (stderr = (stderr + d).slice(-cap)));
    const t = setTimeout(() => {
      timedOut = true;
      try {
        if (process.platform === 'win32') child.kill();
        else process.kill(-child.pid, 'SIGKILL');
      } catch {
        // gone already
      }
    }, minutes * 60 * 1000);
    child.on('error', (e) => {
      clearTimeout(t);
      resolveRun({ exit: null, stdout, stderr: `${stderr}${e.message}`, seconds: (Date.now() - started) / 1000, timedOut });
    });
    child.on('close', (code) => {
      clearTimeout(t);
      resolveRun({ exit: code, stdout, stderr, seconds: Math.round((Date.now() - started) / 100) / 10, timedOut });
    });
  });
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };

/** Serves a folder on this machine alone, for the screenshot of a step's output: { url, close }. */
function serveFolder(dir) {
  const root = resolve(dir);
  const server = createServer((req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\])+/, '');
    let file = resolve(root, path);
    if (file !== root && !file.startsWith(root + sep)) return res.writeHead(403).end();
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (!existsSync(file)) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': TYPES[extname(file).toLowerCase()] || 'application/octet-stream' });
    createReadStream(file).pipe(res);
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r({ url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((c) => server.close(c)) })));
}

/**
 * Runs every step of an approved protocol as attempt `n`, and writes its record. `env`
 * holds the keys; `today` is the day the record names.
 */
export async function runAttempt(cfg, p, { slug, n, today, env = process.env, browser = findBrowser(env) }) {
  const dir = join(runsDir(cfg.stateDir, slug), `attempt-${n}`);
  if (existsSync(dir)) throw new Error(`the attempt folder ${dir} exists already`);
  const work = join(dir, 'work');
  const shotsDir = join(dir, 'shots');
  mkdirSync(work, { recursive: true });
  mkdirSync(shotsDir, { recursive: true });
  const limits = limitsOf(p, DEFAULTS.researchLimits);
  const app = resolveApp(cfg);
  const record = { slug, attempt: n, fingerprint: fingerprint(p), kind: p.kind, ranOn: today, limits, spentUsd: 0, steps: [] };
  const skipped = new Map();
  const byId = new Map();
  const keep = (r) => {
    record.steps.push(r);
    byId.set(r.id, r);
    if (!r.ok && !r.skipped) for (const id of stoppedBy(p, r)) if (!skipped.has(id)) skipped.set(id, `step ${r.id} failed`);
  };

  for (const s of p.steps) {
    const kind = stepKind(s);
    const base = { id: s.id, kind, does: s.does, ...(s.variant ? { variant: s.variant } : {}) };
    if (skipped.has(s.id)) {
      keep({ ...base, ok: false, skipped: true, why: `not run: ${skipped.get(s.id)}` });
      continue;
    }
    const out = join(dir, 'out', s.id);
    mkdirSync(out, { recursive: true });

    if (kind === 'command' || kind === 'sample') {
      const sample = kind === 'sample' ? (cfg.samples || []).find((x) => x.name === s.sample) : null;
      if (kind === 'sample' && !sample) {
        keep({ ...base, ok: false, why: `the settings have no sample command "${s.sample}" any more` });
        continue;
      }
      const command = kind === 'sample' ? fillSample(sample.command, { input: s.input, out }) : s.command;
      const r = await runShell(command, { cwd: kind === 'sample' ? cfg.projectRoot : work, env: stepEnv(env, { DISCOVERY_HARNESS_APP: app ?? '', DISCOVERY_HARNESS_WORK: work, DISCOVERY_HARNESS_OUT: out }), minutes: limits.minutes });
      const so = tail(r.stdout, DEFAULTS.researchOutputChars);
      const se = tail(r.stderr, DEFAULTS.researchOutputChars);
      const cost = reportedCost(r.stdout);
      keep({
        ...base,
        ...(kind === 'sample' ? { sample: s.sample, input: s.input ?? null } : {}),
        command: kind === 'command' ? s.command : sample.command,
        ok: r.exit === 0 && !r.timedOut,
        exit: r.exit,
        ...(r.timedOut ? { why: `stopped after ${limits.minutes} minute(s), the protocol's limit` } : r.exit !== 0 ? { why: `it exited with ${r.exit}` } : {}),
        seconds: r.seconds,
        stdout: so.text,
        stderr: se.text,
        ...(so.cut || se.cut ? { outputCut: true } : {}),
        ...(cost !== null ? { reportedCostUsd: cost } : {}),
        files: filesUnder(out),
      });
      continue;
    }

    if (kind === 'ask') {
      const model = modelOf(s.ask, env);
      const price = priceOf(s.ask, model, env);
      const key = env[ASSISTANTS[s.ask].key];
      if (!key) {
        keep({ ...base, ask: s.ask, model, ok: false, why: `no ${ASSISTANTS[s.ask].key}: discovery-harness doctor says where the keys go` });
        continue;
      }
      if (!price) {
        keep({ ...base, ask: s.ask, model, ok: false, why: `no price is known for ${model}, so its cost could not be counted: set DISCOVERY_HARNESS_PRICE_${s.ask.toUpperCase()}="<input>,<output>" in dollars per million tokens` });
        continue;
      }
      const worst = worstCost(s.prompt, DEFAULTS.researchMaxTokens, price);
      if (record.spentUsd + worst > limits.usd) {
        keep({ ...base, ask: s.ask, model, ok: false, why: `not asked: the call could cost up to $${worst}, and $${Math.round(record.spentUsd * 10000) / 10000} of the $${limits.usd} limit is spent` });
        continue;
      }
      const started = Date.now();
      try {
        const got = await generate(s.ask, s.prompt, { model, key, maxTokens: DEFAULTS.researchMaxTokens, env });
        const usage = got.usage ?? { input: Math.ceil(s.prompt.length / 3) + 50, output: DEFAULTS.researchMaxTokens };
        const cost = costOf(usage, price);
        record.spentUsd = Math.round((record.spentUsd + cost) * 10000) / 10000;
        const name = s.save || 'answer.md';
        writeFileSync(join(out, name), answerFile(got.text, name));
        keep({ ...base, ask: s.ask, model, ok: !!got.text.trim(), ...(got.text.trim() ? {} : { why: 'the answer was empty' }), seconds: Math.round((Date.now() - started) / 100) / 10, usage, ...(got.usage ? {} : { usageNotReported: true }), costUsd: cost, price, answerCharacters: got.text.length, files: filesUnder(out) });
      } catch (err) {
        keep({ ...base, ask: s.ask, model, ok: false, why: err.message, seconds: Math.round((Date.now() - started) / 100) / 10 });
      }
      continue;
    }

    if (kind === 'read') {
      const started = Date.now();
      let res;
      try {
        res = await request({ url: s.read.url }, env);
      } catch (err) {
        keep({ ...base, url: s.read.url, ok: false, why: err.message });
        continue;
      }
      const text = res.status === 200 ? pageText(res.text) : '';
      if (res.status === 200) {
        writeFileSync(join(out, 'page.html'), res.text);
        writeFileSync(join(out, 'page.txt'), text);
      }
      const lower = text.toLowerCase();
      const found = Object.fromEntries((s.read.find || []).map((f) => [f, lower.includes(String(f).toLowerCase())]));
      const subjects = (p.subjects || []).filter((x) => x.step === s.id);
      const unnamed = subjects.filter((x) => !lower.includes(x.name.toLowerCase())).map((x) => x.name);
      const ok = res.status === 200 && !unnamed.length;
      keep({
        ...base,
        url: s.read.url,
        ...(s.read.record ? { record: s.read.record } : {}),
        ok,
        status: res.status,
        ...(res.status !== 200 ? { why: `it answers ${res.status}` } : unnamed.length ? { why: `the record does not name ${unnamed.join(', ')}` } : {}),
        readOn: today,
        seconds: Math.round((Date.now() - started) / 100) / 10,
        textCharacters: text.length,
        textHash: createHash('sha256').update(text).digest('hex').slice(0, 16),
        ...(s.read.find?.length ? { found } : {}),
        files: filesUnder(out),
      });
      continue;
    }

    if (kind === 'shoot') {
      const sh = s.shoot;
      const steps = (sh.steps || []).map((x) => (typeof x === 'string' ? parseStep(x) : x));
      if (!browser) {
        keep({ ...base, name: sh.name, ok: false, why: 'no Chrome, Chromium, Edge or Brave is installed to take the screenshot (DISCOVERY_HARNESS_BROWSER may name one)' });
        continue;
      }
      let url;
      let server = null;
      let of;
      if (sh.step) {
        const from = byId.get(sh.step);
        if (!from?.ok) {
          keep({ ...base, name: sh.name, ok: false, skipped: true, why: `not run: step ${sh.step} did not succeed` });
          continue;
        }
        const file = sh.file || 'index.html';
        if (!existsSync(join(dir, 'out', sh.step, file))) {
          keep({ ...base, name: sh.name, ok: false, why: `step ${sh.step} made no ${file}` });
          continue;
        }
        server = await serveFolder(join(dir, 'out', sh.step));
        url = `${server.url}/${file.split('/').map(encodeURIComponent).join('/')}`;
        of = { step: sh.step, file };
      } else if (sh.path) {
        const problem = cfg.appUrl ? appUrlProblem(cfg.appUrl, cfg.product.domains) : 'the settings name no address where a demo copy of the app runs (appUrl)';
        if (problem) {
          keep({ ...base, name: sh.name, ok: false, why: problem });
          continue;
        }
        url = `${cfg.appUrl.replace(/\/+$/, '')}${sh.path}`;
        of = { url };
      } else {
        url = sh.url;
        of = { url };
      }
      const started = Date.now();
      try {
        const [t] = await takeScreenshots(browser, [{ name: sh.name, url, steps, measure: PAGE_CHECKS }], { size: DEFAULTS.screenshotSize, timeoutSeconds: DEFAULTS.browserTimeoutSeconds });
        writeFileSync(join(shotsDir, sh.name), t.png);
        const measured = t.measured && typeof t.measured === 'object' ? t.measured : null;
        keep({ ...base, name: sh.name, ...of, ok: true, seconds: Math.round((Date.now() - started) / 100) / 10, browser: browser.name, size: DEFAULTS.screenshotSize, ...(measured ? { measured } : {}) });
      } catch (err) {
        keep({ ...base, name: sh.name, ...of, ok: false, why: err.message });
      } finally {
        await server?.close();
      }
    }
  }

  record.ok = record.steps.every((x) => x.ok);
  record.failed = record.steps.filter((x) => !x.ok && !x.skipped).map((x) => x.id);
  record.notRun = record.steps.filter((x) => x.skipped).map((x) => x.id);
  writeJson(join(dir, 'run.json'), record);
  return { ...record, dir };
}

/**
 * What each step of an attempt recorded, as the text a claim's numbers and quotes are
 * checked against: Map(step id → { kind, ok, text }). The text is the step's record,
 * and the page a read step kept or the file a model's answer was saved as.
 */
export function stepTexts(attempt) {
  const out = new Map();
  for (const s of attempt.steps) {
    const parts = [JSON.stringify(s), s.stdout ?? '', s.stderr ?? ''];
    const dir = join(attempt.dir, 'out', s.id);
    if (s.kind === 'read' && existsSync(join(dir, 'page.txt'))) parts.push(readFileSync(join(dir, 'page.txt'), 'utf8'));
    if (s.kind === 'ask') for (const f of s.files || []) parts.push(readFileSync(join(dir, f.path), 'utf8'));
    out.set(s.id, { kind: s.kind, ok: s.ok, text: parts.join('\n') });
  }
  return out;
}
