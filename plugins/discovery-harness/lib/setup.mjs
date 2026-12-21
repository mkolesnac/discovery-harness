/**
 * `discovery-harness setup`: works out the settings file, discovery-harness.json, from
 * what it can read, and writes it.
 *
 *   discovery-harness setup --dry-run [--json] [--set <key>=<value>]…
 *       what it detected, and what it could not settle and must ask (one entry each,
 *       with the options it found); writes nothing
 *   discovery-harness setup --yes [--set <key>=<value>]…
 *       writes the file; fails, naming them, while anything is unsettled
 *
 * The keys `--set` takes: articlesRoute (the site's folder for articles, /blog; / for
 * the top level), appRoot (the folder holding the app's own source, empty for
 * none), appUrl (where a demo copy of the app runs for screenshots, never production;
 * empty for none), siteRoot (the folder holding the site's source, empty for
 * none), property (the Search Console property; empty for none yet), siteUrl (empty while
 * the site has no public address), aliases and domains (comma-separated), language
 * (ISO 639-1), market (a country code, empty for none), competitors (`Name=domain` items,
 * `;`-separated; a name alone where the product has no site of its own; empty for none),
 * assistants (comma-separated), regions (comma-separated country codes, EU, or global
 * alone), social (`network=profile` items, `;`-separated, for the product's own
 * profiles that post drafts are written for; empty for none), scheduler (none, or
 * buffer: where a post draft the owner approved goes, as a draft), author.name, author.role,
 * author.bio (the owner's own words), author.links (comma-separated https addresses of
 * the author's own profiles), author.page (the site's page about the author, empty for
 * none yet) for the real person every new page names, `author=` to remove it, and
 * sample.<name> (a command that runs the product on a
 * sample for original research, with {input} and {out}; empty to remove it). A value given wins over one detected, and one detected
 * over the file as it stands.
 *
 * What it reads: the product record (lib/product.mjs) for the product's name and its
 * buyers' market and the regions it is sold in (the EU added for a member state); the
 * site's source for the product's social profiles it links to; the repository for a folder holding a site (a web framework's config
 * file), the language its pages declare (`<html lang>`), or the live homepage's, and
 * its folder for articles (the pages' routes, from the source or the sitemap); the
 * properties the service account sees in Search Console (where its key file is in
 * place); and which assistants have a key. A site with no public address and no Search
 * Console property yet is settled as such: the AI check needs neither.
 *
 * Exit 0 written or printed · 1 something unsettled or a read failed · 2 used wrongly.
 */
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

import { client, propertyUrl } from './apis/searchConsole.mjs';
import { appUrlProblem, findAppRoots } from './app.mjs';
import { checkSettingsValue, keysSet, loadSchema, readSettings, schedulerKeysSet } from './config.mjs';
import { ASSISTANTS, DEFAULTS, EU_MEMBERS, SCHEDULERS } from './defaults.mjs';
import { HarnessError, UsageError } from './errors.mjs';
import { searchConsoleKeyStatus } from './keys.mjs';
import { request } from './net.mjs';
import { livePages, sourcePages } from './sitePages.mjs';
import { excludeStateDir, projectContext } from './projectRoot.mjs';
import { profilesIn, socialProblems } from './post.mjs';
import { buyersIn, productName } from './records.mjs';
import { parseFlags } from './tool.mjs';

const SET_KEYS = ['siteRoot', 'articlesRoute', 'appRoot', 'appUrl', 'property', 'siteUrl', 'aliases', 'domains', 'language', 'market', 'competitors', 'assistants', 'regions', 'social', 'scheduler'];

/** What the author setting holds: the real person every new page names. */
export const AUTHOR_FIELDS = ['name', 'role', 'bio', 'links', 'page'];

/** `--set` values parsed into setting values. */
export function parseSets(list = []) {
  const out = {};
  for (const item of list) {
    const eq = item.indexOf('=');
    if (eq < 1) throw new UsageError(`--set takes <key>=<value> (got "${item}")`);
    const key = item.slice(0, eq);
    const value = item.slice(eq + 1).trim();
    if (key.startsWith('sample.')) {
      const name = key.slice('sample.'.length);
      if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(name)) throw new UsageError(`--set ${key}: a sample's name is small letters, digits and dashes`);
      if (value && !value.includes('{out}')) throw new UsageError(`--set ${key}: the command writes into {out}, the folder the run gives it`);
      (out.samples ||= []).push({ name, command: value });
      continue;
    }
    if (key === 'author') {
      if (value) throw new UsageError('--set author= takes no value (it removes the author); --set author.name=…, author.role=…, author.bio=…, author.links=…, author.page=… set one');
      out.author = null;
      continue;
    }
    if (key.startsWith('author.')) {
      const field = key.slice('author.'.length);
      if (!AUTHOR_FIELDS.includes(field)) throw new UsageError(`--set ${key}: the author has ${AUTHOR_FIELDS.join(', ')}`);
      if (out.author === null) throw new UsageError('--set author= removes the author; it does not go with author.' + field);
      out.author ||= {};
      if (field === 'links') {
        const links = value ? value.split(',').map((s) => s.trim()).filter(Boolean) : [];
        const bad = links.find((l) => !/^https:\/\/[^\s]+\.[^\s]+/.test(l));
        if (bad) throw new UsageError(`--set author.links: "${bad}" is not an https address`);
        out.author.links = links;
      } else if (field === 'page') {
        const page = value ? `/${value.replace(/^\/+|\/+$/g, '')}` : null;
        if (page && !/^\/[A-Za-z0-9/_-]*$/.test(page)) throw new UsageError(`--set author.page: "${value}" is not a path of the site such as /about`);
        out.author.page = page;
      } else out.author[field] = value.replace(/\s+/g, ' ');
      continue;
    }
    if (!SET_KEYS.includes(key)) throw new UsageError(`--set: unknown key "${key}" (${SET_KEYS.join(', ')})`);
    if (key === 'regions') {
      const list = value.split(',').map((r) => (r.trim().toLowerCase() === 'global' ? 'global' : countryOf(r.trim()))).filter(Boolean);
      if (!list.length) throw new UsageError('--set regions: one or more country codes, EU, or global');
      if (list.includes('global') && list.length > 1) throw new UsageError('--set regions: global stands alone (it means every region)');
      const bad = list.find((r) => r !== 'global' && !/^[A-Z]{2}$/.test(r));
      if (bad) throw new UsageError(`--set regions: "${bad}" is neither a country code (CZ), EU nor global`);
      out.regions = [...new Set(list)];
    } else if (key === 'social') {
      const list = value
        ? value.split(';').map((item) => {
            const at = item.indexOf('=');
            return { network: item.slice(0, at).trim().toLowerCase(), profile: item.slice(at + 1).trim() };
          })
        : [];
      const bad = socialProblems(list);
      if (bad.length) throw new UsageError(`--set social: ${bad[0]}`);
      out.social = list;
    } else if (key === 'scheduler') {
      const name = value.toLowerCase() || 'none';
      if (name !== 'none' && !SCHEDULERS[name]) throw new UsageError(`--set scheduler: none or ${Object.keys(SCHEDULERS).join(', ')} (got "${value}")`);
      out.scheduler = name;
    } else if (key === 'aliases' || key === 'assistants') out[key] = value ? value.split(',').map((s) => s.trim()).filter(Boolean) : [];
    else if (key === 'domains') out.domains = value ? value.split(',').map((s) => s.trim().toLowerCase().replace(/^www\./, '')).filter(Boolean) : [];
    else if (key === 'competitors') {
      out.competitors = value
        ? value.split(';').map((c) => {
            const [name, domain] = c.split('=').map((s) => s.trim());
            return { name, domain: domain ? domain.toLowerCase().replace(/^www\./, '') : null };
          })
        : [];
    } else if (key === 'siteUrl' || key === 'appUrl') out[key] = value.replace(/\/+$/, '');
    else if (key === 'language') out.language = value.toLowerCase();
    else if (key === 'articlesRoute') out.articlesRoute = `/${value.toLowerCase().replace(/^\/+|\/+$/g, '')}`;
    else out[key] = value;
  }
  return out;
}

/** A buyer's market as a country code: `cz` → `CZ`, `uk` → `GB`. */
export function countryOf(market) {
  if (!market) return null;
  const m = market.toUpperCase();
  return m === 'UK' ? 'GB' : m;
}

/**
 * The regions the product is sold in, from its buyers' countries: each country, and the
 * EU after them where one is a member state. Empty where no country is known.
 */
export function regionsOf(countries) {
  const list = [...new Set(countries.filter(Boolean).map(countryOf))];
  return list.some((c) => EU_MEMBERS.includes(c)) && !list.includes('EU') ? [...list, 'EU'] : list;
}

/** Folder names sites give their articles and guides, most usual first. */
export const ARTICLE_FOLDERS = ['blog', 'articles', 'guides', 'resources', 'learn', 'posts', 'insights', 'help', 'knowledge'];

/**
 * The site's folder for articles, from its pages' routes: the folder of that kind
 * ({@link ARTICLE_FOLDERS}) that holds the most pages, or null where none holds one.
 */
export function articlesFolderOf(routes) {
  const count = new Map();
  for (const r of routes) {
    const parts = (r || '').split('/').filter(Boolean);
    if (parts.length === 2 && ARTICLE_FOLDERS.includes(parts[0].toLowerCase())) count.set(parts[0].toLowerCase(), (count.get(parts[0].toLowerCase()) || 0) + 1);
  }
  const best = [...count.entries()].sort((a, b) => b[1] - a[1] || ARTICLE_FOLDERS.indexOf(a[0]) - ARTICLE_FOLDERS.indexOf(b[0]))[0];
  return best ? `/${best[0]}` : null;
}

const domainOfUrl = (url) => {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return null;
  }
};

/**
 * The settings from what was found: { settings, ask: [{ key, why, options }] }. Pure:
 * the arguments carry what the reads returned. A site with no public address yet, or not
 * in Search Console yet, is settled as null: the AI check runs without it.
 */
export function decide({ current, recordText, siteRoots = [], appRoots = [], pageRoutes = [], detectedLanguage = null, profiles = [], properties, keys, schedulerKeys = {}, sets }) {
  const ask = [];
  const has = (k) => Object.prototype.hasOwnProperty.call(sets, k);
  const productRecord = current?.productRecord ?? DEFAULTS.productPath;

  let siteRoot = has('siteRoot') ? sets.siteRoot || null : current && 'siteRoot' in current ? current.siteRoot : null;
  if (!has('siteRoot') && !(current && 'siteRoot' in current)) {
    if (siteRoots.length === 1) siteRoot = siteRoots[0];
    else if (siteRoots.length > 1) ask.push({ key: 'siteRoot', why: 'several folders hold a website; which one is the product\'s site?', options: siteRoots });
  }

  let property = has('property') ? sets.property || null : null;
  if (!has('property')) {
    if (properties) {
      const usable = properties.filter((p) => p.permission !== 'siteUnverifiedUser').map((p) => p.property);
      if (current?.searchConsole?.property && usable.includes(current.searchConsole.property)) property = current.searchConsole.property;
      else if (usable.length === 1) property = usable[0];
      else if (usable.length > 1) ask.push({ key: 'property', why: 'the service account sees several Search Console properties', options: usable });
    } else property = current?.searchConsole?.property ?? null;
  }

  const siteUrl = has('siteUrl') ? sets.siteUrl || null : property ? propertyUrl(property).replace(/\/+$/, '') : current?.siteUrl ?? null;

  // Part 2: where new pages go. The site's own folder for articles where it has one, else /blog.
  const articlesRoute = has('articlesRoute') ? sets.articlesRoute : current?.articlesRoute ?? articlesFolderOf(pageRoutes) ?? '/blog';

  const name = productName(recordText);
  if (!name) ask.push({ key: 'product', why: `there is no product record yet (${productRecord}): the weekly run drafts it with the owner (discovery-harness product write)`, options: [] });
  const domains = [...new Set([...(sets.domains ?? current?.product?.domains ?? []), ...(siteUrl ? [domainOfUrl(siteUrl)] : [])].filter(Boolean))];

  const language = sets.language ?? current?.language ?? detectedLanguage ?? null;
  if (!language) ask.push({ key: 'language', why: 'nothing says which language the buyers ask in', options: [] });
  let market = has('market') ? countryOf(sets.market) : null;
  if (!has('market')) {
    const markets = [...new Set(buyersIn(recordText).map((c) => c.market).filter(Boolean))];
    if (current && 'market' in current) market = current.market;
    else if (markets.length === 1) market = countryOf(markets[0]);
    else if (markets.length > 1) ask.push({ key: 'market', why: 'the product record names buyers in several markets; which country do the buyers asked about live in?', options: markets.map(countryOf) });
  }

  // The regions whose laws and regulators the watch list follows: the buyers' countries, with the EU for a member state.
  let regions = sets.regions ?? current?.regions ?? null;
  let regionsDetected = false;
  if (!regions) {
    const found = regionsOf([...buyersIn(recordText).map((c) => c.market), market]);
    if (found.length) {
      regions = found;
      regionsDetected = true;
    } else if (name) ask.push({ key: 'regions', why: "nothing says where the product is sold (a buyer's Market: line); which countries' laws apply to it, or is it global?", options: ['global'] });
  }

  // Part 6: the app's source, found by its build files outside the site's folder, and where a demo copy of it runs.
  let appRoot = has('appRoot') ? sets.appRoot || null : current && 'appRoot' in current ? current.appRoot : null;
  if (!has('appRoot') && !(current && 'appRoot' in current)) {
    if (appRoots.length === 1) appRoot = appRoots[0];
    else if (appRoots.length > 1) ask.push({ key: 'appRoot', why: "several folders hold an app's source; which one is the product's app?", options: appRoots });
  }
  const appUrl = has('appUrl') ? sets.appUrl || null : current?.appUrl ?? null;
  const urlProblem = appUrl ? appUrlProblem(appUrl, domains) : null;
  if (urlProblem) ask.push({ key: 'appUrl', why: urlProblem, options: [] });

  // Part 7: the commands that run the product on a sample, the owner's alone; a value given replaces one of the same name, an empty one removes it.
  const samples = [...(current?.samples ?? [])];
  for (const s of sets.samples ?? []) {
    const at = samples.findIndex((x) => x.name === s.name);
    if (at >= 0) samples.splice(at, 1);
    if (s.command) samples.splice(at >= 0 ? at : samples.length, 0, s);
  }

  // The product's own social profiles, for post drafts: those the site links to, confirmed by the owner; unset until then, never asked here.
  let social = has('social') ? sets.social : current && 'social' in current ? current.social : null;
  let socialDetected = false;
  if (social === null && profiles.length) {
    social = profiles;
    socialDetected = true;
  }

  // Where approved post drafts go: the owner's choice once made; until then a scheduler whose key the owner put in the key file, else none.
  const withKey = Object.keys(SCHEDULERS).filter((n) => schedulerKeys?.[n]);
  const scheduler = has('scheduler') ? sets.scheduler : current?.scheduler ?? (withKey.length === 1 ? withKey[0] : 'none');

  // The author every new page names: the owner's own words, given through --set, never detected or made up; unset until the weekly run asks.
  let author = has('author') && sets.author === null ? null : current?.author ?? null;
  if (has('author') && sets.author) {
    author = { name: '', role: '', bio: '', links: [], page: null, ...(author ?? {}), ...sets.author };
    const missing = ['name', 'role', 'bio'].filter((f) => !author[f]?.trim());
    if (missing.length) ask.push({ key: 'author', why: `the author has no ${missing.join(', ')} yet: the owner gives them in their own words (--set author.${missing[0]}=…)`, options: [] });
  }

  const assistants = sets.assistants ?? Object.keys(ASSISTANTS).filter((a) => keys[a]);
  return {
    settings: {
      version: 1,
      productRecord,
      siteRoot,
      siteUrl,
      articlesRoute,
      appRoot,
      appUrl,
      samples,
      searchConsole: { property },
      product: { name, aliases: sets.aliases ?? current?.product?.aliases ?? [], domains },
      language,
      market,
      ...(regions ? { regions } : {}),
      ...(social ? { social } : {}),
      scheduler,
      ...(author ? { author } : {}),
      assistants,
      questions: current?.questions ?? DEFAULTS.questionsPath,
      competitors: sets.competitors ?? current?.competitors ?? [],
    },
    ask,
    regionsDetected,
    socialDetected,
  };
}

/** The config files of web frameworks and site generators: a folder holding one holds a site. */
export const SITE_MARKERS = [
  /^astro\.config\.(m?js|ts)$/,
  /^next\.config\.(m?js|ts)$/,
  /^svelte\.config\.(m?js|ts)$/,
  /^nuxt\.config\.(m?js|ts)$/,
  /^gatsby-config\.(m?js|ts)$/,
  /^docusaurus\.config\.(m?js|ts)$/,
  /^(\.eleventy\.js|eleventy\.config\.(m?js|cjs))$/,
  /^hugo\.(toml|yaml|json)$/,
  /^_config\.yml$/,
];
const SKIP = new Set(['node_modules', '.git', 'dist', 'build', '.discovery-harness', 'vendor', 'tmp']);

/** The folders holding a site, relative to the project root, three levels deep at most. */
export function findSiteRoots(projectRoot, depth = 3) {
  const out = [];
  const walk = (dir, level) => {
    let names;
    try {
      names = readdirSync(dir);
    } catch {
      return;
    }
    if (names.some((n) => SITE_MARKERS.some((re) => re.test(n)))) out.push(relative(projectRoot, dir) || '.');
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

/** The language an HTML page declares (`<html lang="cs-CZ">` → `cs`), or null. */
export function htmlLang(text) {
  const m = /<html[^>]*\slang=["']?([a-zA-Z]{2})(?:[-_][a-zA-Z]+)?["']?/i.exec(text || '');
  return m ? m[1].toLowerCase() : null;
}

/** The language the site's source declares, from the first page file that sets one. */
export function sourceLanguage(root, depth = 4) {
  const walk = (dir, level) => {
    let names;
    try {
      names = readdirSync(dir).sort();
    } catch {
      return null;
    }
    for (const n of names) {
      if (SKIP.has(n) || n.startsWith('.')) continue;
      const full = join(dir, n);
      const st = statSync(full);
      if (st.isDirectory()) {
        if (level < depth) {
          const got = walk(full, level + 1);
          if (got) return got;
        }
      } else if (/\.(astro|html|svelte|vue|njk|hbs|tsx|jsx)$/.test(n)) {
        const got = htmlLang(readFileSync(full, 'utf8'));
        if (got) return got;
      }
    }
    return null;
  };
  return walk(root, 0);
}

/** The text of the site's source files, for the links it holds (its footer's profiles). */
export function sourceText(root, depth = 4) {
  const out = [];
  const walk = (dir, level) => {
    let names;
    try {
      names = readdirSync(dir).sort();
    } catch {
      return;
    }
    for (const n of names) {
      if (SKIP.has(n) || n.startsWith('.')) continue;
      const full = join(dir, n);
      const st = statSync(full);
      if (st.isDirectory()) {
        if (level < depth) walk(full, level + 1);
      } else if (/\.(astro|html|svelte|vue|njk|hbs|tsx|jsx|ts|js|mdx?|json|ya?ml|toml)$/.test(n) && st.size < 500_000) out.push(readFileSync(full, 'utf8'));
    }
  };
  walk(root, 0);
  return out.join('\n');
}

/**
 * What setup works out, writing nothing: the settings it would write, what it must ask,
 * its notes, the site and app folders it found and the Search Console properties the
 * key sees. `setup --dry-run` prints it; `preview` works from it where the project has
 * no settings file yet.
 */
export async function detectSettings({ ctx, env, pluginRoot, sets = {} }) {
  const existing = readSettings(ctx.settingsPath, pluginRoot);
  const current = existing.settings ?? null;

  const notes = [];
  const recordPath = resolve(ctx.projectRoot, current?.productRecord ?? DEFAULTS.productPath);
  const recordText = existsSync(recordPath) ? readFileSync(recordPath, 'utf8') : '';
  const siteRoots = findSiteRoots(ctx.projectRoot);
  const root = sets.siteRoot ?? current?.siteRoot ?? (siteRoots.length === 1 ? siteRoots[0] : null);
  const appRoots = findAppRoots(ctx.projectRoot, root);
  let detectedLanguage = root ? sourceLanguage(resolve(ctx.projectRoot, root)) : null;

  let properties = null;
  const sc = searchConsoleKeyStatus(ctx.userStateDir, env);
  if (sc.state === 'ok') {
    try {
      properties = await client({ keyPath: sc.path, env }).sites();
    } catch (err) {
      if (!(err instanceof HarnessError)) throw err;
      notes.push(`Search Console: ${err.message}`);
    }
  } else notes.push(`Search Console: the key file is ${sc.state}; the site is measured in the AI check alone until it is in place`);

  const liveUrl = sets.siteUrl || (properties?.length === 1 ? propertyUrl(properties[0].property) : current?.siteUrl);
  if (!detectedLanguage && liveUrl) {
    try {
      const res = await request({ url: liveUrl.replace(/\/*$/, '/') }, env);
      if (res.status === 200) detectedLanguage = htmlLang(res.text);
    } catch (err) {
      if (!(err instanceof HarnessError)) throw err;
    }
  }

  const pageRoutes = root ? sourcePages(resolve(ctx.projectRoot, root), DEFAULTS.indexMaxPages).map((p) => p.route) : liveUrl ? (await livePages(liveUrl, DEFAULTS.indexMaxPages, env)).map((p) => p.route) : [];
  const profiles = root ? profilesIn(sourceText(resolve(ctx.projectRoot, root))) : [];
  const { settings, ask, regionsDetected, socialDetected } = decide({ current, recordText, siteRoots, appRoots, pageRoutes, detectedLanguage, profiles, properties, keys: keysSet(env), schedulerKeys: schedulerKeysSet(env), sets });
  if (!sets.articlesRoute && !current?.articlesRoute && !articlesFolderOf(pageRoutes)) notes.push(`the site has no folder for articles yet: new pages go under ${settings.articlesRoute} (--set articlesRoute=<path> to choose another)`);
  if (regionsDetected) notes.push(`the regions were read from the buyers' markets: ${settings.regions.join(', ')}; the weekly run confirms them with the owner (--set regions=… to change them)`);
  if (!('scheduler' in sets) && !current?.scheduler && settings.scheduler !== 'none') notes.push(`a ${SCHEDULERS[settings.scheduler].label} key is in the key file: post drafts you approve go to ${SCHEDULERS[settings.scheduler].label} as drafts (--set scheduler=none to copy them yourself)`);
  if (socialDetected) notes.push(`the social profiles were read from the site's links: ${settings.social.map((x) => x.profile).join(', ')}; the weekly run confirms them with the owner (--set social=… to change them)`);
  return { settingsPath: ctx.settingsPath, settings, ask, notes, siteRoots, appRoots, properties: properties?.map((p) => p.property) ?? null };
}

/** Runs `setup` with the dispatcher's io; returns the exit code. */
export async function runSetup(args, io) {
  const { flags } = parseFlags(args, { 'dry-run': 'bool', yes: 'bool', json: 'bool', set: 'list' });
  if (!!flags['dry-run'] === !!flags.yes) throw new UsageError('setup takes --dry-run or --yes');
  const sets = parseSets(flags.set);
  const ctx = projectContext(io.cwd, io.env);
  const report = await detectSettings({ ctx, env: io.env, pluginRoot: io.pluginRoot, sets });
  const { settings, ask, notes } = report;

  if (flags['dry-run']) {
    if (flags.json) io.out(JSON.stringify(report, null, 2));
    else {
      io.out(JSON.stringify(settings, null, 2));
      for (const a of ask) io.out(`to ask: ${a.key}: ${a.why}${a.options.length ? ` (${a.options.join(', ')})` : ''}`);
      for (const n of notes) io.out(`note: ${n}`);
    }
    return 0;
  }
  if (ask.length) throw new HarnessError('setup cannot write the settings yet; these are unsettled:', { details: ask.map((a) => `${a.key}: ${a.why}`) });
  const errors = checkSettingsValue(settings, loadSchema(io.pluginRoot));
  if (errors.length) throw new HarnessError('the settings would not be valid:', { details: errors });
  writeFileSync(ctx.settingsPath, `${JSON.stringify(settings, null, 2)}\n`);
  if (excludeStateDir(io.cwd)) io.err('discovery-harness: git now ignores .discovery-harness/ in this clone (the measurement history stays out of the repository)');
  io.out(`wrote ${ctx.settingsPath}`);
  return 0;
}
