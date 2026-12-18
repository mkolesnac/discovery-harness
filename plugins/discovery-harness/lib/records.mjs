import { existsSync, readFileSync } from 'node:fs';

/**
 * Reading the project's product record (lib/product.mjs says its form): the product's
 * name from its title, its `##` sections, and its buyers with their market. Pure.
 */

/** The product's name from the record's title, `# What <product> does …`, or null. */
export function productName(factsText) {
  const m = /^#\s+What\s+(.+?)\s+does\b/m.exec(factsText || '');
  return m ? m[1].trim() : null;
}

/** A Markdown file's `##` sections by heading (the heading's text up to an em dash). */
export function sections(text) {
  const out = {};
  let current = null;
  for (const line of (text || '').split('\n')) {
    const h = /^##\s+(.+?)\s*$/.exec(line);
    if (h) {
      current = h[1].split(/\s+[—–]\s+/)[0].trim();
      out[current] = [];
    } else if (current) out[current].push(line);
  }
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.join('\n').trim()]));
}

/**
 * The buyers: each heading (`##` or deeper) whose text carries a `Market:` line is one
 * kind of buyer; a text with no such line has one per `##` section.
 */
export function buyersIn(text) {
  if (!text) return [];
  const cards = [];
  let current = null;
  for (const line of text.split('\n')) {
    const h = /^#{2,4}\s+(.+?)\s*$/.exec(line);
    if (h) cards.push((current = { name: h[1].trim(), lines: [] }));
    else if (current) current.lines.push(line);
  }
  const all = cards.map((c) => ({ name: c.name, text: c.lines.join('\n').trim(), market: marketOf(c.lines.join('\n')) }));
  const withMarket = all.filter((c) => c.market);
  return withMarket.length ? withMarket : all.filter((c) => c.text);
}

/** A buyer's market, lowercase (`cz`), from its `Market:` line, or null. */
export function marketOf(text) {
  const m = /Market:\**\s*([A-Za-z]{2})\b/.exec(text || '');
  return m ? m[1].toLowerCase() : null;
}

/** What a question draft reads in the record: the product's name, every section, and the buyers. */
export function readRecord(path, read = (p) => (p && existsSync(p) ? readFileSync(p, 'utf8') : null)) {
  const text = read(path);
  return {
    product: productName(text),
    facts: text === null ? null : sections(text),
    buyers: text === null ? null : buyersIn(text),
  };
}
