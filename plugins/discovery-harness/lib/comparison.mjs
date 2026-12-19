/**
 * A comparison page's rules (part 4): the brief's "How it compares with <competitor>"
 * section, held to the competitor's record. A page brief's own rules are
 * `lib/brief.mjs` → `checkBrief`; a page's text against its brief, dates and ranking
 * words included, is `checkPage` there.
 *
 *   "compare": { "competitor": "Ledgerly", "kind": "vs" | "alternatives",
 *     "rows": [{ "what": "Per-word rates",
 *                "ours": { "text", "fact" },
 *                "theirs": { "text", "source": { "url", "read" } },
 *                "ahead": "product" | "competitor" | "even" }],
 *     "noRowAhead": "<why no row has the competitor ahead>" }
 */
import { SUPERLATIVE, claimProblems } from './brief.mjs';
import { competitorSlug, daysBetween, lineKey } from './competitor.mjs';
import { COMPARISON_KINDS } from './defaults.mjs';

const ranks = (t) => new RegExp(SUPERLATIVE.source, 'i').test(t || '');

/**
 * The comparison's problems, one line each. `records` maps a competitor's slug to its
 * parsed record; `comparisonsInWindow` counts the comparison briefs of the last
 * `windowWeeks` weeks, unless this is a refresh.
 */
export function checkComparison(c, { factSections, records, product, today, maxDays, minRows, comparisonsInWindow = 0, maxComparisons = Infinity, windowWeeks = 1 }) {
  if (!c) return [];
  const errors = [];
  const record = c.competitor ? records.get(competitorSlug(c.competitor)) : null;
  if (!c.competitor) return ['the comparison names no competitor'];
  if (!record) errors.push(`${c.competitor} has no competitor record: write it first (competitors write)`);
  if (!COMPARISON_KINDS.includes(c.kind)) errors.push(`the comparison's kind "${c.kind ?? ''}" is none of ${COMPARISON_KINDS.join(', ')}`);
  const rows = Array.isArray(c.rows) ? c.rows : [];
  if (rows.length < minRows) errors.push(`the comparison holds ${rows.length} row(s); it takes at least ${minRows}`);
  const lines = new Map((record?.lines || []).map((l) => [lineKey(l), l]));
  rows.forEach((r, i) => {
    const at = `row ${i + 1}${r.what ? ` "${r.what.slice(0, 40)}"` : ''}`;
    if (!r.what?.trim()) errors.push(`${at}: it says not what a buyer weighs`);
    if (ranks(r.what)) errors.push(`${at}: what a buyer weighs is a feature or a price, not a ranking`);
    if (!r.ours?.text || !r.theirs?.text) {
      errors.push(`${at}: a row shows both sides, ${product}'s and ${c.competitor}'s`);
      return;
    }
    if (!r.ours.fact) errors.push(`${at}: ${product}'s side rests on the product record`);
    else errors.push(...claimProblems('claim', r.ours, factSections).map((e) => `${at}: ${e}`));
    if (ranks(r.ours.text)) errors.push(`${at}: ${product}'s side ranks it above others; that needs a sourced line, not a fact`);
    if (!r.theirs.source) errors.push(`${at}: ${c.competitor}'s side rests on a line of its record, with its page and date`);
    else if (record) {
      const line = lines.get(lineKey(r.theirs));
      if (!line) errors.push(`${at}: ${c.competitor}'s record has no line "${r.theirs.text.slice(0, 50)}" read at ${r.theirs.source.url}`);
      else if (line.source.read !== r.theirs.source.read) errors.push(`${at}: the record read that line on ${line.source.read}, not ${r.theirs.source.read}`);
      else if (today && daysBetween(line.source.read, today) > maxDays) errors.push(`${at}: the line was read ${daysBetween(line.source.read, today)} days ago; read its page again first (at most ${maxDays} days)`);
    }
    if (!['product', 'competitor', 'even'].includes(r.ahead)) errors.push(`${at}: say who is ahead: product, competitor or even`);
  });
  if (rows.length && !rows.some((r) => r.ahead === 'competitor') && !c.noRowAhead?.trim()) {
    errors.push(`no row has ${c.competitor} ahead: add the row where it is (its record, or ${product}'s "never does" lines), or say in "noRowAhead" why there is none`);
  }
  if (comparisonsInWindow >= maxComparisons) errors.push(`${comparisonsInWindow} comparison page(s) were briefed in the last ${windowWeeks} week(s), the ceiling (${maxComparisons})`);
  return errors;
}
