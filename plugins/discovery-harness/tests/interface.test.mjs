/**
 * What a project may rely on (docs/settings.md → „What a project may rely on") agrees
 * with the plugin: every tool, doc and skill is listed, and nothing listed is missing.
 * Every settings key and every default has its entry in that doc.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test } from 'vitest';

import { DEFAULTS } from '../lib/defaults.mjs';
import { listDocs } from '../lib/docs.mjs';
import { TOOLS } from '../lib/tools.mjs';
import { PLUGIN_ROOT } from './helpers.mjs';

const doc = readFileSync(join(PLUGIN_ROOT, 'docs', 'settings.md'), 'utf8');
const section = (heading) => {
  const start = doc.indexOf(`\n## ${heading}\n`);
  expect(start, heading).toBeGreaterThan(-1);
  const rest = doc.slice(start + heading.length + 5);
  const end = rest.search(/\n## /);
  return end === -1 ? rest : rest.slice(0, end);
};
const bullet = (text, label) => {
  const m = new RegExp(`- \\*\\*${label}\\*\\*[\\s\\S]*?(?=\\n- \\*\\*|$)`).exec(text);
  expect(m, label).not.toBeNull();
  return m[0];
};
const ticked = (text) => [...text.matchAll(/`([a-z0-9/-]+)`/g)].map((m) => m[1]);

const rely = section('What a project may rely on');

test('the tools listed are the tool table', () => {
  const listed = ticked(bullet(rely, 'The commands').split('the tools')[1]);
  expect(listed.sort()).toEqual(TOOLS.map((t) => t.name).sort());
});

test('the docs listed are the docs there are', () => {
  expect(ticked(bullet(rely, 'The docs')).filter((n) => !n.includes('discovery-harness') && n !== 'docs' && n !== 'path').sort()).toEqual(listDocs(PLUGIN_ROOT));
});

test('the skills listed are the skills there are', () => {
  const skills = readdirSync(join(PLUGIN_ROOT, 'skills')).filter((d) => existsSync(join(PLUGIN_ROOT, 'skills', d, 'SKILL.md')));
  const listed = [...bullet(rely, 'The skills:').matchAll(/\/discovery-harness:([a-z-]+)/g)].map((m) => m[1]);
  expect(listed.sort()).toEqual(skills.sort());
  for (const s of skills) {
    const text = readFileSync(join(PLUGIN_ROOT, 'skills', s, 'SKILL.md'), 'utf8');
    expect(text).toMatch(new RegExp(`^---\\nname: ${s}\\ndescription: "`));
  }
});

test('every settings key has its heading', () => {
  const schema = JSON.parse(readFileSync(join(PLUGIN_ROOT, 'schema', 'discovery-harness.schema.json'), 'utf8'));
  const keys = Object.entries(schema.properties)
    .filter(([k]) => k !== '$schema')
    .flatMap(([k, v]) => (v.type === 'object' && v.properties ? Object.keys(v.properties).map((c) => `${k}.${c}`) : [k]));
  for (const k of keys) expect(doc, k).toContain(`\n### \`${k}\`\n`);
});

test('every default is named', () => {
  const defaults = section("The plugin's defaults");
  for (const k of Object.keys(DEFAULTS)) expect(defaults, k).toContain(`\`${k}\``);
});

test("the plugin's manifest has no version: the commit is the version", () => {
  expect(JSON.parse(readFileSync(join(PLUGIN_ROOT, '.claude-plugin', 'plugin.json'), 'utf8'))).not.toHaveProperty('version');
});

test('no doc or skill names a path into the plugin for a project to call', () => {
  for (const f of ['skills/weekly/SKILL.md', 'docs/weekly.md', 'skills/preview/SKILL.md', 'docs/preview.md']) {
    const text = readFileSync(join(PLUGIN_ROOT, f), 'utf8');
    expect(text, f).not.toMatch(/CLAUDE_PLUGIN_ROOT|node \S+\.mjs|tools\/\S+\.mjs/);
  }
});

test('no tracked file names another plugin of the family: the plugin stands alone', () => {
  const repo = join(PLUGIN_ROOT, '..', '..');
  const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { cwd: repo, encoding: 'utf8' }).split('\n').filter(Boolean);
  const other = ['design', 'harness'].join('-');
  const naming = files.filter((f) => existsSync(join(repo, f)) && readFileSync(join(repo, f), 'utf8').toLowerCase().includes(other));
  expect(naming).toEqual([]);
});
