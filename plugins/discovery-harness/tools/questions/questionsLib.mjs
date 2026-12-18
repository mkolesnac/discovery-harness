/**
 * The pure half of `discovery-harness questions`: the searches a draft reads, the
 * stdin a write takes, and the names a set is checked against.
 */
import { DEFAULTS, QUESTION_KINDS } from '../../lib/defaults.mjs';

/** The searches of the newest `weeks` search weeks summed, most seen first, `limit` of them. */
export function topSearches(searchWeeks, { weeks = 4, limit = 30 } = {}) {
  const sum = new Map();
  for (const w of searchWeeks.slice(-weeks)) {
    for (const q of w.queries || []) {
      const s = sum.get(q.query) || { query: q.query, impressions: 0, clicks: 0 };
      s.impressions += q.impressions;
      s.clicks += q.clicks;
      sum.set(q.query, s);
    }
  }
  return [...sum.values()].sort((a, b) => b.impressions - a.impressions || b.clicks - a.clicks).slice(0, limit);
}

/** The names that make a question a brand question: the product, its aliases, its domains. */
export function productNames(cfg) {
  const domain = (() => {
    try {
      return new URL(cfg.siteUrl).hostname.replace(/^www\./, '');
    } catch {
      return null;
    }
  })();
  return [...new Set([cfg.product.name, ...cfg.product.aliases, ...(cfg.product.domains || []), domain].filter(Boolean))];
}

/** Whether names in this language change their ending. */
export function inflects(language) {
  return DEFAULTS.inflectingLanguages.includes(language);
}

/** The questions a write takes on stdin: a JSON list of { kind, text }. Throws a message on anything else. */
export function parseWanted(text) {
  let list;
  try {
    list = JSON.parse(text);
  } catch {
    throw new Error('stdin is not JSON: give a list of {"kind", "text"}');
  }
  if (!Array.isArray(list)) throw new Error('stdin is not a list of {"kind", "text"}');
  return list.map((q, i) => {
    if (!q || typeof q.text !== 'string' || !q.text.trim()) throw new Error(`item ${i + 1} has no text`);
    if (!QUESTION_KINDS.includes(q.kind)) throw new Error(`item ${i + 1} has kind "${q.kind}" (${QUESTION_KINDS.join(', ')})`);
    return { kind: q.kind, text: q.text.trim() };
  });
}
