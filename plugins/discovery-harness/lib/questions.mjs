/**
 * The question set: the buyer questions the AI check asks every week, kept as a
 * Markdown file in the site's repository (`questions` in the settings, by default
 * discovery/questions.md), written by `discovery-harness questions write` alone:
 *
 *   # Buyer questions for Wordbill
 *
 *   Version 2, confirmed 2026-12-18.
 *
 *   | Id | Kind | Question |
 *   | --- | --- | --- |
 *   | q01 | category | What's the best invoicing software for freelance translators? |
 *
 * An id is never given to another question, so one week compares with the next. A
 * change to the set raises its version; the report compares weeks of one version.
 */
import { QUESTION_KINDS } from './defaults.mjs';

const ROW = /^\|\s*(q\d+)\s*\|\s*([a-z]+)\s*\|\s*(.+?)\s*\|\s*$/;

/** The questions the weekly scores count: every kind but `fact`, whose answers the fact check reads. */
export const scored = (questions) => questions.filter((q) => q.kind !== 'fact');

/** The file parsed: { version, confirmed, questions: [{ id, kind, text }] }. */
export function parseQuestions(text) {
  const v = /^Version\s+(\d+),\s+confirmed\s+(\d{4}-\d{2}-\d{2})\./m.exec(text);
  const questions = [];
  for (const line of text.split('\n')) {
    const m = ROW.exec(line);
    if (m) questions.push({ id: m[1], kind: m[2], text: m[3].replace(/\\\|/g, '|') });
  }
  const r = /^Retired:\s*(.+?)\.?\s*$/m.exec(text);
  const retired = r ? r[1].split(/,\s*/).filter((id) => /^q\d+$/.test(id)) : [];
  return { version: v ? Number(v[1]) : null, confirmed: v ? v[2] : null, questions, retired };
}

const mentions = (text, names, inflect) => names.some((n) => new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRe(n)}${inflect ? '\\p{L}{0,4}' : ''}($|[^\\p{L}\\p{N}])`, 'iu').test(text));

export function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** The set's problems, one line each: empty when it may be asked. */
export function checkQuestions(parsed, { names, min, max, inflect = false }) {
  const errors = [];
  if (parsed.version === null) errors.push('the line "Version <n>, confirmed <date>." is missing');
  const n = parsed.questions.length;
  if (n < min || n > max) errors.push(`it holds ${n} questions; a set holds ${min} to ${max}`);
  const seen = new Set();
  for (const q of parsed.questions) {
    if (seen.has(q.id)) errors.push(`${q.id}: the id is used twice`);
    seen.add(q.id);
    if (!QUESTION_KINDS.includes(q.kind)) errors.push(`${q.id}: unknown kind "${q.kind}" (${QUESTION_KINDS.join(', ')})`);
    const named = mentions(q.text, names, inflect);
    const byName = q.kind === 'brand' || q.kind === 'fact';
    if (byName && !named) errors.push(`${q.id}: a ${q.kind} question names the product`);
    if (!byName && named) errors.push(`${q.id}: only a brand or fact question names the product; this one would tell the assistant the answer`);
  }
  return errors;
}

/**
 * The next set from the current one and the questions wanted ([{ kind, text }]): a
 * question already asked keeps its id, a new one takes the next free id, and the
 * version moves when anything changed. Returns { version, questions, changed }.
 */
export function nextSet(current, wanted) {
  const byText = new Map((current?.questions || []).map((q) => [norm(q.text), q]));
  let top = Math.max(0, ...(current?.questions || []).map((q) => Number(q.id.slice(1))), ...(current?.retired || []).map((id) => Number(id.slice(1))));
  const questions = wanted.map((w) => {
    const old = byText.get(norm(w.text));
    if (old && old.kind === w.kind) return { ...old, text: w.text.trim() };
    top += 1;
    return { id: `q${String(top).padStart(2, '0')}`, kind: w.kind, text: w.text.trim() };
  });
  const same =
    current &&
    current.questions.length === questions.length &&
    current.questions.every((q, i) => q.id === questions[i].id && q.kind === questions[i].kind && q.text === questions[i].text);
  const kept = new Set(questions.map((q) => q.id));
  const retired = [...new Set([...(current?.retired || []), ...(current?.questions || []).map((q) => q.id).filter((id) => !kept.has(id))])].sort();
  return { version: same ? current.version : (current?.version ?? 0) + 1, questions, retired, changed: !same };
}

const norm = (s) => s.trim().toLowerCase().replace(/\s+/g, ' ');

/** The file's text. */
export function formatQuestions({ product, version, confirmed, questions, retired = [] }) {
  return [
    `# Buyer questions for ${product}`,
    '',
    `Version ${version}, confirmed ${confirmed}.`,
    '',
    'The weekly AI check asks each of these, as a buyer would, to every assistant with a key. Only a brand or fact question names the product; the fact questions are asked once in four weeks, to check what the assistants say of it. `/discovery-harness:weekly` changes this file when you ask it to; an id is never reused.',
    '',
    '| Id | Kind | Question |',
    '| --- | --- | --- |',
    ...questions.map((q) => `| ${q.id} | ${q.kind} | ${q.text.replace(/\|/g, '\\|')} |`),
    ...(retired.length ? ['', `Retired: ${retired.join(', ')}.`] : []),
    '',
  ].join('\n');
}
