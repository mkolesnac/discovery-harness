/**
 * The app the product is (part 6), as against its marketing site: where its source is
 * (`appRoot`), where a running copy of it answers for screenshots (`appUrl`), and which
 * browser on this machine takes them. Shared by setup, doctor and `changes`.
 */
import { existsSync, readdirSync, statSync } from 'node:fs';
import { delimiter, join, relative, resolve, sep } from 'node:path';

/** Files that mark the root of an app's source. */
export const APP_MARKERS = [
  /^package\.json$/,
  /^go\.mod$/,
  /^Cargo\.toml$/,
  /^pyproject\.toml$/,
  /^requirements\.txt$/,
  /^Gemfile$/,
  /^composer\.json$/,
  /^pubspec\.yaml$/,
  /^build\.gradle(\.kts)?$/,
  /^Package\.swift$/,
  /^pom\.xml$/,
  /^mix\.exs$/,
  /\.xcodeproj$/,
  /\.csproj$/,
];

const SKIP = new Set(['node_modules', '.git', 'dist', 'build', '.discovery-harness', 'vendor', 'tmp', 'discovery', 'tests', 'test', 'fixtures']);

/**
 * The folders that hold an app's source, relative to the project root ('.' for the
 * root), two levels deep at most, leaving out the site's own folder and anything in it.
 */
export function findAppRoots(projectRoot, siteRoot = null, depth = 2) {
  const site = siteRoot ? resolve(projectRoot, siteRoot) : null;
  const inSite = (dir) => site && (dir === site || dir.startsWith(site + sep));
  const out = [];
  const walk = (dir, level) => {
    if (inSite(dir)) return;
    let names;
    try {
      names = readdirSync(dir);
    } catch {
      return;
    }
    if (names.some((n) => APP_MARKERS.some((m) => m.test(n)))) {
      out.push(relative(projectRoot, dir) || '.');
      return;
    }
    if (level >= depth) return;
    for (const n of names.sort()) {
      if (SKIP.has(n) || n.startsWith('.')) continue;
      const full = join(dir, n);
      if (statSync(full).isDirectory()) walk(full, level + 1);
    }
  };
  walk(projectRoot, 0);
  return out;
}

/** Labels in an address that mark a copy of the app that is not the one customers use. */
const TEST_LABEL = /(^|[.-])(staging|stage|dev|develop|test|testing|qa|sandbox|preview|demo)([.-]|$)/;
const LOCAL = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\]|::1|0\.0\.0\.0)$|\.(localhost|test|local|internal)$/;

/**
 * Why `appUrl` may not be used for screenshots, or null where it may: screenshots are
 * taken from a copy of the app running on this machine or on a staging address, with
 * demo data, never from the production app, whose screens show customers' data. An
 * address on one of the product's own domains is production unless a label of it says
 * otherwise (staging., -dev, preview.); one on localhost, a .test or .localhost name, or
 * a private network address never is.
 */
export function appUrlProblem(url, domains = []) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return `"${url}" is not an address`;
  }
  if (!/^https?:$/.test(u.protocol)) return `"${url}" is not an http or https address`;
  const host = u.hostname.toLowerCase();
  if (LOCAL.test(host) || /^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(host)) return null;
  const own = domains.find((d) => host === d || host.endsWith(`.${d}`));
  if (!own) return null;
  const sub = host === own ? '' : host.slice(0, -own.length - 1);
  if (TEST_LABEL.test(sub)) return null;
  return `${url} is the product's own address (${own}), so it is the app customers use: screenshots are taken from a copy running on this machine or on a staging address, with demo data, never from production`;
}

/** The browsers that can take screenshots, by where they are installed on each system. */
const BROWSERS = {
  darwin: [
    ['Google Chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'],
    ['Chromium', '/Applications/Chromium.app/Contents/MacOS/Chromium'],
    ['Microsoft Edge', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'],
    ['Brave', '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser'],
  ],
  linux: [
    ['Google Chrome', 'google-chrome'],
    ['Google Chrome', 'google-chrome-stable'],
    ['Chromium', 'chromium'],
    ['Chromium', 'chromium-browser'],
    ['Microsoft Edge', 'microsoft-edge'],
    ['Brave', 'brave-browser'],
  ],
  win32: [
    ['Google Chrome', 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'],
    ['Microsoft Edge', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'],
    ['Brave', 'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe'],
  ],
};

/**
 * The browser screenshots are taken with: { name, path }, or null. DISCOVERY_HARNESS_BROWSER
 * names one (a path) where the owner wants another; else the first of Chrome, Chromium,
 * Edge and Brave installed. Every one of them speaks the same debugging protocol.
 */
export function findBrowser(env = process.env, platform = process.platform, exists = existsSync) {
  const set = (env.DISCOVERY_HARNESS_BROWSER || '').trim();
  if (set) return exists(set) ? { name: 'the browser DISCOVERY_HARNESS_BROWSER names', path: set } : null;
  const home = env.HOME || '';
  for (const [name, p] of BROWSERS[platform] || []) {
    if (p.includes('/') || p.includes('\\')) {
      if (exists(p)) return { name, path: p };
      if (platform === 'darwin' && home && exists(join(home, p))) return { name, path: join(home, p) };
    } else {
      for (const dir of (env.PATH || '').split(delimiter).filter(Boolean)) {
        if (exists(join(dir, p))) return { name, path: join(dir, p) };
      }
    }
  }
  return null;
}
