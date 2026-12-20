/**
 * Screenshots of the running app (part 6), taken by a Chrome, Chromium, Edge or Brave
 * already on the machine (lib/app.mjs finds it), headless, in a fresh empty profile made
 * for the run and removed after it, so none of the owner's sign-ins, cookies or
 * extensions take part. It is driven through the browser's own debugging protocol over
 * Node's built-in WebSocket: no dependency.
 *
 * A shot is { name, url, steps: [{ click } | { type, text } | { wait } | { waitFor }] }:
 * the page is opened at `url`, each step is done in order, and the window is captured
 * at `size` (CSS pixels, at `scale` times the density).
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { HarnessError } from './errors.mjs';

/** The arguments the browser is started with. */
export function browserArgs(profileDir, size) {
  return [
    '--headless=new',
    '--remote-debugging-port=0',
    `--user-data-dir=${profileDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-sync',
    '--disable-background-networking',
    '--hide-scrollbars',
    '--mute-audio',
    '--password-store=basic',
    '--use-mock-keychain',
    `--window-size=${size.width},${size.height}`,
    'about:blank',
  ];
}

/** The debugging address a browser prints on start, or null. */
export function devtoolsAddress(text) {
  return /DevTools listening on (ws:\/\/\S+)/.exec(text || '')?.[1] ?? null;
}

/** A step as the page runs it: a script that returns true where the step could be done. */
export function stepScript(step) {
  const sel = (s) => JSON.stringify(s);
  if ('click' in step) return `(() => { const e = document.querySelector(${sel(step.click)}); if (!e) return false; e.scrollIntoView({ block: 'center' }); e.click(); return true; })()`;
  if ('type' in step)
    return `(() => { const e = document.querySelector(${sel(step.type)}); if (!e) return false; e.focus(); const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), 'value')?.set; if (set) set.call(e, ${JSON.stringify(step.text ?? '')}); else e.value = ${JSON.stringify(step.text ?? '')}; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`;
  if ('waitFor' in step) return `!!document.querySelector(${sel(step.waitFor)})`;
  return null;
}

/** A debugging-protocol connection: send(method, params, sessionId) and events. */
export class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.listeners = [];
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString('utf8'));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject, method } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new HarnessError(`the browser refused ${method}: ${msg.error.message}`));
        else resolve(msg.result ?? {});
      } else if (msg.method) for (const l of [...this.listeners]) l(msg);
    });
    ws.addEventListener('close', () => {
      for (const { reject, method } of this.pending.values()) reject(new HarnessError(`the browser closed before answering ${method}`));
      this.pending.clear();
    });
  }

  static open(address, timeoutMs) {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(address);
      const t = setTimeout(() => reject(new HarnessError('the browser did not answer on its debugging address')), timeoutMs);
      ws.addEventListener('open', () => {
        clearTimeout(t);
        resolve(new Cdp(ws));
      });
      ws.addEventListener('error', () => {
        clearTimeout(t);
        reject(new HarnessError('could not reach the browser on its debugging address'));
      });
    });
  }

  send(method, params = {}, sessionId) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, method });
      this.ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  }

  /** The next event `method` of `sessionId`, or a HarnessError after `timeoutMs`. */
  event(method, sessionId, timeoutMs, what) {
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => {
        this.listeners = this.listeners.filter((l) => l !== on);
        reject(new HarnessError(what));
      }, timeoutMs);
      const on = (msg) => {
        if (msg.method !== method || (sessionId && msg.sessionId !== sessionId)) return;
        clearTimeout(t);
        this.listeners = this.listeners.filter((l) => l !== on);
        resolve(msg.params);
      };
      this.listeners.push(on);
    });
  }

  close() {
    try {
      this.ws.close();
    } catch {
      // closed already
    }
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Opens one page, does its steps and captures it: the PNG's bytes. Where the shot has a
 * `measure` expression, the page runs it before the capture, and its value is
 * `onMeasure`'s.
 */
export async function shootOne(cdp, shot, { size, timeoutMs, onMeasure = () => {} }) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  try {
    await cdp.send('Page.enable', {}, sessionId);
    await cdp.send('Runtime.enable', {}, sessionId);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: size.width, height: size.height, deviceScaleFactor: size.scale, mobile: false }, sessionId);
    const loaded = cdp.event('Page.loadEventFired', sessionId, timeoutMs, `${shot.url} did not finish loading in ${Math.round(timeoutMs / 1000)} seconds: is the app running there?`);
    const nav = await cdp.send('Page.navigate', { url: shot.url }, sessionId);
    if (nav.errorText) {
      loaded.catch(() => {});
      throw new HarnessError(`${shot.url} did not open (${nav.errorText}): is the app running there?`);
    }
    await loaded;
    await sleep(500);
    for (const step of shot.steps || []) {
      if ('wait' in step) {
        await sleep(Number(step.wait));
        continue;
      }
      const expression = stepScript(step);
      const until = Date.now() + ('waitFor' in step ? timeoutMs : 0);
      for (;;) {
        const r = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, sessionId);
        if (r.result?.value === true) break;
        if (Date.now() >= until) {
          const sel = step.click ?? step.type ?? step.waitFor;
          throw new HarnessError(`${shot.name}: the page at ${shot.url} has no element "${sel}"`);
        }
        await sleep(250);
      }
      await sleep(300);
    }
    if (shot.measure) {
      const r = await cdp.send('Runtime.evaluate', { expression: shot.measure, returnByValue: true, awaitPromise: true }, sessionId);
      onMeasure(r.result?.value ?? null);
    }
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' }, sessionId);
    return Buffer.from(data, 'base64');
  } finally {
    await cdp.send('Target.closeTarget', { targetId }).catch(() => {});
  }
}

/**
 * Starts the browser in a fresh profile, takes every shot, and stops it again, the
 * profile removed: [{ name, png, measured }]. `browser` is lib/app.mjs's findBrowser().
 */
export async function takeScreenshots(browser, shots, { size, timeoutSeconds }) {
  const timeoutMs = timeoutSeconds * 1000;
  const profile = mkdtempSync(join(tmpdir(), 'dsh-browser-'));
  const child = spawn(browser.path, browserArgs(profile, size), { stdio: ['ignore', 'ignore', 'pipe'] });
  let cdp = null;
  try {
    const address = await new Promise((resolve, reject) => {
      let err = '';
      const t = setTimeout(() => reject(new HarnessError(`${browser.name} did not start in ${timeoutSeconds} seconds`)), timeoutMs);
      child.stderr.on('data', (d) => {
        err += d;
        const a = devtoolsAddress(err);
        if (a) {
          clearTimeout(t);
          resolve(a);
        }
      });
      child.on('error', (e) => {
        clearTimeout(t);
        reject(new HarnessError(`${browser.name} could not be started: ${e.message}`));
      });
      child.on('exit', (code) => {
        clearTimeout(t);
        reject(new HarnessError(`${browser.name} stopped as it started (exit ${code})`));
      });
    });
    cdp = await Cdp.open(address, timeoutMs);
    const out = [];
    for (const shot of shots) {
      let measured = null;
      const png = await shootOne(cdp, shot, { size, timeoutMs, onMeasure: (v) => (measured = v) });
      out.push({ name: shot.name, png, measured });
    }
    await cdp.send('Browser.close').catch(() => {});
    return out;
  } finally {
    cdp?.close();
    if (child.exitCode === null) child.kill();
    await new Promise((r) => (child.exitCode !== null ? r() : child.once('exit', r)));
    rmSync(profile, { recursive: true, force: true });
  }
}
