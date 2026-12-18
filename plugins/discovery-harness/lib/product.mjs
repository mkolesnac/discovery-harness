/**
 * The product record: what the product does and for whom, kept in the site's
 * repository (`productRecord` in the settings, by default discovery/product.md),
 * drafted by the weekly run from the repository, confirmed by the owner, and written by
 * `discovery-harness product write` alone:
 *
 *   # What Wordbill does — the product, as discovery-harness reads it
 *
 *   Confirmed 2026-12-18.
 *
 *   ## In one paragraph
 *   ## What it does            (bullets)
 *   ## What it never does      (bullets)
 *   ## Who buys it
 *   ### <a kind of buyer>      (their situation, then `- Market: us.`)
 *
 * It says only what the product does and for whom: the claims a question and a brief
 * rest on.
 */
import { marketOf, buyersIn, productName, sections } from './records.mjs';

/** The record parsed: { name, confirmed, paragraph, does, never, buyers }. */
export function parseProduct(text) {
  const s = sections(text);
  const bullets = (t) => (t || '').split('\n').map((l) => /^\s*[-*]\s+(.+)$/.exec(l)?.[1]).filter(Boolean);
  return {
    name: productName(text),
    confirmed: /^Confirmed\s+(\d{4}-\d{2}-\d{2})\./m.exec(text || '')?.[1] ?? null,
    paragraph: s['In one paragraph'] ?? null,
    does: bullets(s['What it does']),
    never: bullets(s['What it never does']),
    buyers: buyersIn(text),
  };
}

/** The record's problems, one line each: empty when it may be written. */
export function checkProduct(p) {
  const errors = [];
  if (!p.name || !p.name.trim()) errors.push('the product has no name');
  if (!p.paragraph || p.paragraph.trim().length < 40) errors.push('"In one paragraph" says too little to draft a question from');
  if (!p.does?.length) errors.push('"What it does" lists nothing');
  if (!p.buyers?.length) errors.push('"Who buys it" names no kind of buyer');
  for (const b of p.buyers || []) if (!b.market || !/^[a-z]{2}$/.test(b.market)) errors.push(`${b.name || 'a buyer'}: give a two-letter market (us, cz, gb …)`);
  return errors;
}

/** The record's text from { name, paragraph, does, never, buyers: [{ name, text, market }] }. */
export function formatProduct({ name, confirmed, paragraph, does = [], never = [], buyers = [] }) {
  return [
    `# What ${name} does — the product, as discovery-harness reads it`,
    '',
    `Confirmed ${confirmed}. The buyer questions are drafted from this file alone; every line is something the product does today, or someone it is for. \`/discovery-harness:weekly\` changes it when you ask it to.`,
    '',
    '## In one paragraph',
    '',
    paragraph.trim(),
    '',
    '## What it does',
    '',
    ...does.map((d) => `- ${d}`),
    '',
    '## What it never does',
    '',
    ...(never.length ? never.map((d) => `- ${d}`) : ['- Nothing listed yet.']),
    '',
    '## Who buys it',
    '',
    ...buyers.flatMap((b) => [`### ${b.name}`, '', b.text.trim(), '', `- Market: ${b.market.toLowerCase()}.`, '']),
  ].join('\n');
}

export { marketOf };
