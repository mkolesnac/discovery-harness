/**
 * The dispatcher and its built-ins: routing, help, a tool's --help, config show,
 * docs path, doctor (which makes the key file), and setup (what it settles, what it
 * asks, what it writes).
 */
import { existsSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, describe, expect, test } from 'vitest';

import { route, toolHeader } from '../lib/cli.mjs';
import { findAppRoots } from '../lib/app.mjs';
import { articlesFolderOf, decide, findSiteRoots, htmlLang, parseSets, regionsOf, sourceLanguage } from '../lib/setup.mjs';
import { TOOLS } from '../lib/tools.mjs';
import { PLUGIN_ROOT, cleanup, git, makeProject, run, tempDir } from './helpers.mjs';

afterAll(cleanup);

describe('routing', () => {
  test('help, built-ins, tools, a tool\'s help, unknown', () => {
    expect(route([])).toEqual({ kind: 'help', exitCode: 2 });
    expect(route(['help'])).toEqual({ kind: 'help', exitCode: 0 });
    expect(route(['doctor'])).toMatchObject({ kind: 'builtin', command: 'doctor' });
    expect(route(['report', '--json'])).toMatchObject({ kind: 'tool', args: ['--json'] });
    expect(route(['report', '--help'])).toMatchObject({ kind: 'toolHelp' });
    expect(route(['nope'])).toEqual({ kind: 'unknown', name: 'nope' });
  });

  test('every tool row has its program, its usage in the header, and a test beside it', () => {
    for (const t of TOOLS) {
      const file = join(PLUGIN_ROOT, t.path);
      expect(existsSync(file), t.path).toBe(true);
      expect(toolHeader(readFileSync(file, 'utf8')), t.name).toMatch(new RegExp(`discovery-harness ${t.name}`));
      expect(existsSync(file.replace(/\.mjs$/, '.test.mjs')), `${t.name} test`).toBe(true);
    }
  });

  test('help lists every tool; an unknown command fails with 2', () => {
    const h = run(['help']);
    expect(h.status).toBe(0);
    for (const t of TOOLS) expect(h.stdout).toContain(`  ${t.name}`);
    const u = run(['nope']);
    expect(u.status).toBe(2);
    expect(u.stderr).toMatch(/unknown command "nope"/);
  });

  test("a tool's --help prints its header", () => {
    expect(run(['history', '--help']).stdout).toMatch(/^history — what the weekly run has to do/);
  });
});

describe('built-ins in the fixture', () => {
  test('config show resolves the settings, without a secret, and has git ignore the state folder', () => {
    const { dir, env } = makeProject();
    const r = run(['config', 'show', '--json'], { cwd: dir, env });
    expect(r.status).toBe(0);
    const c = JSON.parse(r.stdout);
    expect(c).toMatchObject({ productRecord: 'discovery/product.md', siteRoot: 'site', keysSet: { chatgpt: true, perplexity: true, claude: true, gemini: true }, searchConsoleKey: { state: 'ok' } });
    expect(JSON.stringify(c)).not.toContain('test-openai');
    expect(readFileSync(join(dir, '.git', 'info', 'exclude'), 'utf8')).toContain('/.discovery-harness/');
  });

  test('config show without settings: exit 3, pointing at the skill', () => {
    const { dir, env } = makeProject({ settings: false });
    const r = run(['config', 'show'], { cwd: dir, env });
    expect(r.status).toBe(3);
    expect(r.stderr).toMatch(/\/discovery-harness:weekly sets it up/);
  });

  test('config show without a product record warns and goes on', () => {
    const { dir, env } = makeProject();
    rmSync(join(dir, 'discovery', 'product.md'));
    const r = run(['config', 'show'], { cwd: dir, env });
    expect(r.status).toBe(0);
    expect(r.stderr).toMatch(/warning: there is no product record yet/);
  });

  test('docs path', () => {
    expect(run(['docs', 'path', 'weekly']).stdout.trim()).toBe(join(PLUGIN_ROOT, 'docs', 'weekly.md'));
    expect(run(['docs', 'path', '../x']).status).toBe(2);
  });

  test('doctor makes the key file, private, and the keys in it reach the tools', () => {
    const { dir, env, ctx } = makeProject({ keys: false, searchConsole: false });
    const r = run(['doctor'], { cwd: dir, env });
    expect(r.status).toBe(0);
    const keys = join(ctx.userStateDir, 'keys.env');
    expect(statSync(keys).mode & 0o777).toBe(0o600);
    expect(r.stdout).toMatch(/LESS {2}key GEMINI_API_KEY +Gemini is left out of the AI check/);
    expect(r.stdout).toMatch(/LESS {2}search console +no Search Console key file/);
    writeFileSync(keys, 'GEMINI_API_KEY=from-file\n');
    expect(run(['doctor'], { cwd: dir, env }).stdout).toMatch(/ok {4}key GEMINI_API_KEY +Gemini is checked \(key from the keys file\)/);
    expect(JSON.parse(run(['config', 'show', '--json'], { cwd: dir, env }).stdout).keysSet.gemini).toBe(true);
  });

  test('doctor outside a repository fails on the settings line', () => {
    const r = run(['doctor'], { cwd: tempDir(), env: { PATH: process.env.PATH, HOME: tempDir() } });
    expect(r.status).toBe(1);
    expect(r.stdout).toMatch(/MISS {2}settings +not inside a git repository/);
  });
});

describe('setup', () => {
  test('--set values', () => {
    expect(parseSets(['aliases=A, B', 'competitors=Ledgerly=www.Ledgerly.example;Tallybook', 'siteUrl=https://x.example/'])).toEqual({
      aliases: ['A', 'B'],
      competitors: [{ name: 'Ledgerly', domain: 'ledgerly.example' }, { name: 'Tallybook', domain: null }],
      siteUrl: 'https://x.example',
    });
    expect(() => parseSets(['colour=red'])).toThrow(/unknown key "colour"/);
  });

  test('what it cannot settle it asks, with the options found', () => {
    const { ask } = decide({
      current: null,
      recordText: '### A\nMarket: cz.\n### B\nMarket: uk.\n',
      siteRoots: ['site', 'docs-site'],
      properties: [{ property: 'sc-domain:a.example', permission: 'siteOwner' }, { property: 'https://b.example/', permission: 'siteFullUser' }],
      keys: {},
      sets: {},
    });
    expect(ask.map((a) => [a.key, a.options])).toEqual([
      ['siteRoot', ['site', 'docs-site']],
      ['property', ['sc-domain:a.example', 'https://b.example/']],
      ['product', []],
      ['language', []],
      ['market', ['CZ', 'GB']],
    ]);
  });

  test('a site not live yet: no address, no property, nothing asked about them', () => {
    const { settings, ask } = decide({ current: null, recordText: '# What Wordbill does\n## Who buys it\n### A\n- Market: cz.\n', siteRoots: ['web'], detectedLanguage: 'cs', properties: null, keys: { claude: true }, sets: {} });
    expect(ask).toEqual([]);
    expect(settings).toMatchObject({ siteRoot: 'web', siteUrl: null, searchConsole: { property: null }, language: 'cs', market: 'CZ', regions: ['CZ', 'EU'], assistants: ['claude'], product: { name: 'Wordbill', domains: [] } });
  });

  test('the site folder and its language are found in the repository', () => {
    const { dir } = makeProject();
    expect(findSiteRoots(dir)).toEqual([]);
    writeFileSync(join(dir, 'site', 'astro.config.mjs'), 'export default {};\n');
    expect(findSiteRoots(dir)).toEqual(['site']);
    expect(sourceLanguage(join(dir, 'site'))).toBe('en');
    expect(htmlLang('<html class="x" lang="cs-CZ">')).toBe('cs');
  });

  test("the app's source is found outside the site's folder, and its demo address is never production", () => {
    const { dir } = makeProject();
    expect(findAppRoots(dir, 'site')).toEqual(['app']);
    writeFileSync(join(dir, 'site', 'package.json'), '{}\n');
    expect(findAppRoots(dir, 'site')).toEqual(['app']);
    writeFileSync(join(dir, 'package.json'), '{}\n');
    expect(findAppRoots(dir, 'site')).toEqual(['.']);
    const base = { current: null, recordText: '# What Wordbill does\n', detectedLanguage: 'en', properties: null, keys: {}, sets: {} };
    expect(decide({ ...base, appRoots: ['api', 'web'] }).ask.find((a) => a.key === 'appRoot').options).toEqual(['api', 'web']);
    const prod = decide({ ...base, sets: { domains: ['wordbill.example'], appUrl: 'https://app.wordbill.example' } });
    expect(prod.ask.find((a) => a.key === 'appUrl').why).toMatch(/never from production/);
    expect(decide({ ...base, sets: { domains: ['wordbill.example'], appUrl: 'https://staging.wordbill.example' } }).ask.find((a) => a.key === 'appUrl')).toBeUndefined();
    expect(decide({ ...base, sets: { appUrl: 'http://localhost:5173' } }).settings).toMatchObject({ appUrl: 'http://localhost:5173', appRoot: null });
    expect(parseSets(['appUrl=http://localhost:5173/', 'appRoot=../app'])).toEqual({ appUrl: 'http://localhost:5173', appRoot: '../app' });
  });

  test('the sample commands are the owner\'s: set, replaced and removed by name', () => {
    const base = { current: { samples: [{ name: 'a', command: 'x {out}' }, { name: 'b', command: 'y {out}' }] }, recordText: '# What Wordbill does\n', detectedLanguage: 'en', properties: null, keys: {}, sets: {} };
    expect(decide(base).settings.samples).toEqual(base.current.samples);
    expect(decide({ ...base, sets: parseSets(['sample.a=z {input} {out}', 'sample.b=', 'sample.c=w {out}']) }).settings.samples).toEqual([{ name: 'a', command: 'z {input} {out}' }, { name: 'c', command: 'w {out}' }]);
    expect(() => parseSets(['sample.a=no output folder'])).toThrow(/\{out\}/);
    expect(() => parseSets(['sample.A b=x {out}'])).toThrow(/small letters/);
  });

  test('the regions: the buyers\' countries with the EU for a member state, kept once answered, asked where nothing says', () => {
    const base = { current: null, detectedLanguage: 'en', properties: null, keys: {}, sets: {} };
    expect(decide({ ...base, recordText: '# What Wordbill does\n### A\nMarket: cz.\n### B\nMarket: uk.\n' }).settings.regions).toEqual(['CZ', 'GB', 'EU']);
    expect(regionsOf(['us', 'ca'])).toEqual(['US', 'CA']);
    const none = decide({ ...base, recordText: '# What Wordbill does\n' });
    expect(none.settings.regions).toBeUndefined();
    expect(none.ask.find((a) => a.key === 'regions').options).toEqual(['global']);
    expect(decide({ ...base, recordText: '# What Wordbill does\n', current: { regions: ['global'] } }).settings.regions).toEqual(['global']);
    expect(decide({ ...base, recordText: '# What Wordbill does\n### A\nMarket: cz.\n', sets: parseSets(['regions=sk, eu']) }).settings.regions).toEqual(['SK', 'EU']);
    expect(() => parseSets(['regions=global,CZ'])).toThrow(/global stands alone/);
    expect(() => parseSets(['regions=Czechia'])).toThrow(/neither a country code/);
  });

  test("the site's folder for articles: the one its pages use, else /blog, or the owner's", () => {
    expect(articlesFolderOf(['/', '/pricing', '/features/word-counts', '/blog/a', '/blog/b', '/guides/c'])).toBe('/blog');
    expect(articlesFolderOf(['/guides/a', '/guides/b', '/blog/c'])).toBe('/guides');
    expect(articlesFolderOf(['/', '/pricing', '/features/word-counts', '/blog/2026/a'])).toBeNull();
    const base = { current: null, recordText: '# What Wordbill does\n', detectedLanguage: 'en', properties: null, keys: {}, sets: {} };
    expect(decide({ ...base, pageRoutes: ['/guides/a'] }).settings.articlesRoute).toBe('/guides');
    expect(decide({ ...base, pageRoutes: ['/'] }).settings.articlesRoute).toBe('/blog');
    expect(decide({ ...base, current: { articlesRoute: '/learn' }, pageRoutes: ['/guides/a'] }).settings.articlesRoute).toBe('/learn');
    expect(decide({ ...base, sets: parseSets(['articlesRoute=Resources/']) }).settings.articlesRoute).toBe('/resources');
    expect(parseSets(['articlesRoute=']).articlesRoute).toBe('/');
  });

  test("the author: the owner's own words through --set, never detected, kept, removed on request", () => {
    const base = { current: null, recordText: '# What Wordbill does\n', keys: {}, sets: {} };
    expect(decide(base).settings).not.toHaveProperty('author');
    expect(decide(base).ask.map((a) => a.key)).not.toContain('author');
    const sets = parseSets(['author.name=Mara Lind', 'author.role=founder of Wordbill', 'author.bio=Mara  translated from German for twelve years.', 'author.links=https://mara-lind.example', 'author.page=about/']);
    const author = { name: 'Mara Lind', role: 'founder of Wordbill', bio: 'Mara translated from German for twelve years.', links: ['https://mara-lind.example'], page: '/about' };
    expect(decide({ ...base, sets }).settings.author).toEqual(author);
    expect(decide({ ...base, current: { author } }).settings.author).toEqual(author);
    expect(decide({ ...base, current: { author }, sets: parseSets(['author.role=translator and founder']) }).settings.author).toEqual({ ...author, role: 'translator and founder' });
    expect(decide({ ...base, current: { author }, sets: parseSets(['author.page=']) }).settings.author.page).toBeNull();
    expect(decide({ ...base, current: { author }, sets: parseSets(['author=']) }).settings).not.toHaveProperty('author');
    expect(decide({ ...base, sets: parseSets(['author.name=Mara Lind']) }).ask).toContainEqual({ key: 'author', why: 'the author has no role, bio yet: the owner gives them in their own words (--set author.role=…)', options: [] });
    expect(() => parseSets(['author.photo=x'])).toThrow('the author has name, role, bio, links, page');
    expect(() => parseSets(['author.links=mara-lind.example'])).toThrow('is not an https address');
    expect(() => parseSets(['author=Mara'])).toThrow('takes no value');
  });

  test('the social profiles: read from the site, kept once answered, none on request, never asked', () => {
    const base = { current: null, recordText: '# What Wordbill does\n', keys: {}, sets: {} };
    const found = [{ network: 'linkedin', profile: 'https://www.linkedin.com/company/wordbill' }];
    expect(decide({ ...base, profiles: found })).toMatchObject({ settings: { social: found }, socialDetected: true });
    expect(decide({ ...base, profiles: [] }).settings).not.toHaveProperty('social');
    expect(decide({ ...base, profiles: [] }).ask.map((a) => a.key)).not.toContain('social');
    expect(decide({ ...base, current: { social: [] }, profiles: found }).settings.social).toEqual([]);
    expect(parseSets(['social=linkedin=https://www.linkedin.com/company/wordbill;bluesky=https://bsky.app/profile/wordbill.example']).social).toEqual([
      { network: 'linkedin', profile: 'https://www.linkedin.com/company/wordbill' },
      { network: 'bluesky', profile: 'https://bsky.app/profile/wordbill.example' },
    ]);
    expect(parseSets(['social=']).social).toEqual([]);
    expect(() => parseSets(['social=myspace=https://myspace.example/wordbill'])).toThrow('"myspace" is none of');
    expect(() => parseSets(['social=linkedin=https://www.linkedin.com/in/someone'])).toThrow('is not the address of a profile on LinkedIn');
  });

  test('a first setup in the fixture writes the settings from what it reads', () => {
    const { dir, env } = makeProject({ settings: false });
    delete env.PERPLEXITY_API_KEY;
    writeFileSync(join(dir, 'site', 'astro.config.mjs'), 'export default {};\n');
    const dry = JSON.parse(run(['setup', '--dry-run', '--json'], { cwd: dir, env }).stdout);
    expect(dry.ask).toEqual([]);
    expect(dry.settings).toEqual({
      version: 1,
      productRecord: 'discovery/product.md',
      siteRoot: 'site',
      siteUrl: 'https://wordbill.example',
      articlesRoute: '/blog',
      appRoot: 'app',
      appUrl: null,
      samples: [],
      searchConsole: { property: 'sc-domain:wordbill.example' },
      product: { name: 'Wordbill', aliases: [], domains: ['wordbill.example'] },
      language: 'en',
      market: 'US',
      regions: ['US'],
      social: [
        { network: 'linkedin', profile: 'https://www.linkedin.com/company/wordbill' },
        { network: 'x', profile: 'https://x.com/wordbill' },
      ],
      scheduler: 'buffer',
      assistants: ['chatgpt', 'claude', 'gemini'],
      questions: 'discovery/questions.md',
      competitors: [],
    });
    expect(dry.notes).toContain('a Buffer key is in the key file: post drafts you approve go to Buffer as drafts (--set scheduler=none to copy them yourself)');
    expect(dry.notes).toContain("the social profiles were read from the site's links: https://www.linkedin.com/company/wordbill, https://x.com/wordbill; the weekly run confirms them with the owner (--set social=… to change them)");
    const r = run(['setup', '--yes', '--set', 'competitors=Ledgerly=ledgerly.example'], { cwd: dir, env });
    expect(r.status).toBe(0);
    expect(JSON.parse(readFileSync(join(dir, 'discovery-harness.json'), 'utf8')).competitors).toEqual([{ name: 'Ledgerly', domain: 'ledgerly.example' }]);
    expect(git(['status', '--porcelain'], dir).split('\n').sort()).toEqual(['?? discovery-harness.json', '?? site/astro.config.mjs']);
  });

  test('without Search Console it writes a site not live yet, and the address can come later', () => {
    const { dir, env } = makeProject({ settings: false, searchConsole: false });
    const r = run(['setup', '--yes'], { cwd: dir, env });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/language: nothing says which language the buyers ask in/);
    expect(run(['setup', '--yes', '--set', 'language=en'], { cwd: dir, env }).status).toBe(0);
    let s = JSON.parse(readFileSync(join(dir, 'discovery-harness.json'), 'utf8'));
    expect(s).toMatchObject({ siteUrl: null, searchConsole: { property: null }, siteRoot: null, language: 'en', market: 'US', scheduler: 'buffer' });
    expect(run(['setup', '--yes', '--set', 'property=sc-domain:wordbill.example'], { cwd: dir, env }).status).toBe(0);
    s = JSON.parse(readFileSync(join(dir, 'discovery-harness.json'), 'utf8'));
    expect(s).toMatchObject({ siteUrl: 'https://wordbill.example', searchConsole: { property: 'sc-domain:wordbill.example' }, product: { domains: ['wordbill.example'] } });
  });

  test('a rerun keeps what was answered before', () => {
    const { dir, env } = makeProject();
    expect(run(['setup', '--yes'], { cwd: dir, env }).status).toBe(0);
    const s = JSON.parse(readFileSync(join(dir, 'discovery-harness.json'), 'utf8'));
    expect(s.product.aliases).toEqual(['WordBill']);
    expect(s.competitors.map((c) => c.name)).toEqual(['Ledgerly', 'Tallybook']);
  });
});
