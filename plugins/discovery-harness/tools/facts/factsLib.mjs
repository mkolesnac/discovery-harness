/**
 * The pure half of `discovery-harness facts`: what the AI assistants claim about the
 * product when asked about it by name (the set's `fact` questions), held to the product
 * record, and what to do about each wrong claim.
 *
 * The run splits each fact answer into claims and gives each a verdict (FACT_VERDICTS).
 * `checkVerdicts` holds them to the answers and the record: a claim is quoted word for
 * word from its answer, a verdict other than `correct` or `confused` names the line of
 * the record it is judged by, and a source is one of the pages that answer cited.
 * `findings` groups the claims that are not correct, counts how many answers repeat each
 * (this fact week and the ones before), and gives each its route:
 *
 *   update      the claim comes from a page of the product's own site: a tuning brief
 *               of kind update puts that page right (step 10e)
 *   correction  it comes from another site's page: a correction draft (a mention of
 *               kind correction) the owner sends to that site
 *   memory      no page cited holds it: the model's own memory, which changes when it is
 *               trained again, so the fix is the product's own pages saying it right
 *   raised      it speaks of safety, legal standing, fraud, a data breach or a named
 *               person: the owner decides, and nothing is drafted
 */
import { FACT_VERDICTS } from '../../lib/defaults.mjs';

const URL_RE = /^https?:\/\/[^\s/]+/;
const flat = (s) => String(s ?? '').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim().toLowerCase();
const NEEDS_RECORD = ['outdated', 'wrong', 'missing'];

/** A domain's host without www, or null. */
export function hostOf(url) {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return null;
  }
}

const onDomain = (d, domain) => !!d && !!domain && (d === domain || d.endsWith(`.${domain}`));

/** The fact answers of a week, as `facts` prints them: [{ questionId, question, assistant, model, text, citations }]. */
export function factAnswers(answers) {
  return answers
    .filter((a) => a.kind === 'fact' && !a.error)
    .map((a) => ({ questionId: a.questionId, question: a.question, assistant: a.assistant, model: a.model, text: a.text, citations: (a.citations || []).map((c) => ({ url: c.url, domain: c.domain ?? hostOf(c.url) })) }))
    .sort((a, b) => a.questionId.localeCompare(b.questionId) || a.assistant.localeCompare(b.assistant));
}

/**
 * The verdicts' problems, one line each: empty when they may be saved. `answers` are
 * the week's fact answers (factAnswers), `recordText` the product record.
 */
export function checkVerdicts(list, { answers, recordText }) {
  if (!Array.isArray(list)) return ['give a JSON list of claims'];
  const errors = [];
  const record = flat(recordText);
  const judged = new Set();
  list.forEach((c, i) => {
    const at = `claim ${i + 1}`;
    const a = answers.find((x) => x.questionId === c.questionId && x.assistant === c.assistant);
    if (!a) {
      errors.push(`${at}: no fact answer of ${c.assistant ?? '?'} to ${c.questionId ?? '?'} this fact week`);
      return;
    }
    judged.add(`${a.assistant}/${a.questionId}`);
    if (!c.claim?.trim()) errors.push(`${at}: no claim`);
    else if (!flat(a.text).includes(flat(c.claim))) errors.push(`${at}: "${c.claim.slice(0, 60)}" is not word for word in ${a.assistant}'s answer: quote the answer, never a paraphrase`);
    if (!FACT_VERDICTS.includes(c.verdict)) errors.push(`${at}: the verdict "${c.verdict ?? ''}" is none of ${FACT_VERDICTS.join(', ')}`);
    if (NEEDS_RECORD.includes(c.verdict) && !c.record?.trim()) errors.push(`${at}: a claim marked ${c.verdict} names the line of the product record it is judged by ("record")`);
    if (c.record?.trim() && !record.includes(flat(c.record))) errors.push(`${at}: "${c.record.slice(0, 60)}" is not a line of the product record: a claim the record does not cover is a question for the owner, never a verdict`);
    if (c.verdict === 'confused' && !c.confusedWith?.trim()) errors.push(`${at}: a confused claim names whom it confuses the product with ("confusedWith")`);
    if (c.source !== undefined && c.source !== null) {
      if (!URL_RE.test(c.source)) errors.push(`${at}: the source is an address, or null where the answer cited none`);
      else if (!a.citations.some((x) => x.url === c.source)) errors.push(`${at}: ${c.source} is not among the pages ${a.assistant}'s answer cited`);
    }
    if (c.raise !== undefined && typeof c.raise !== 'boolean') errors.push(`${at}: "raise" is true or false`);
  });
  for (const a of answers) if (!judged.has(`${a.assistant}/${a.questionId}`)) errors.push(`${a.assistant}'s answer to ${a.questionId} has no claim judged: every fact answer is read, a correct one too`);
  return errors;
}

/** A wrong claim's key: its verdict and the record line it is judged by (or whom it confuses the product with). */
export const findingKey = (c) => `${c.verdict}|${flat(c.verdict === 'confused' ? c.confusedWith : c.record ?? c.claim)}`;

/**
 * Where a claim comes from: `own` (a page of the product's site, with its route),
 * `other` (another site's page), or `none` (no page cited, or the cited page does not
 * hold it: `holds` false).
 */
export function originOf(c, domains) {
  if (!c.source || c.holds === false) return { kind: 'none' };
  const d = hostOf(c.source);
  if (domains.some((own) => onDomain(d, own))) return { kind: 'own', url: c.source, route: new URL(c.source).pathname || '/' };
  return { kind: 'other', url: c.source, site: d };
}

/**
 * The findings: the claims that are not correct, grouped by findingKey, most repeated
 * first: [{ verdict, record, confusedWith, claims: [{ questionId, assistant, claim }],
 * repeats, earlier, finding (repeated `repeat` times or more, or raised), raised,
 * routes: [{ route: update|correction|memory|raised, url?, page?, site? }] }].
 * `earlier` are the claims of fact weeks before, each with its `week`.
 */
export function findings(claims, { domains, earlier = [], repeat }) {
  const groups = new Map();
  for (const c of claims.filter((x) => x.verdict !== 'correct')) {
    const k = findingKey(c);
    const g = groups.get(k) ?? groups.set(k, { verdict: c.verdict, record: c.record ?? null, confusedWith: c.confusedWith ?? null, claims: [], raised: false, origins: [] }).get(k);
    g.claims.push({ questionId: c.questionId, assistant: c.assistant, claim: c.claim });
    g.raised = g.raised || c.raise === true;
    g.origins.push(originOf(c, domains));
  }
  return [...groups.entries()]
    .map(([k, g]) => {
      const before = earlier.filter((c) => c.verdict !== 'correct' && findingKey(c) === k);
      const repeats = g.claims.length + before.length;
      const routes = [];
      if (g.raised) routes.push({ route: 'raised' });
      else {
        const seen = new Set();
        for (const o of g.origins) {
          const r = o.kind === 'own' ? { route: 'update', page: o.route, url: o.url } : o.kind === 'other' ? { route: 'correction', url: o.url, site: o.site } : { route: 'memory' };
          const key = `${r.route}|${r.url ?? ''}`;
          if (!seen.has(key)) routes.push(r);
          seen.add(key);
        }
      }
      return { verdict: g.verdict, record: g.record, confusedWith: g.confusedWith, claims: g.claims, repeats, earlier: [...new Set(before.map((c) => c.week))].sort(), finding: g.raised || repeats >= repeat, raised: g.raised, routes };
    })
    .sort((a, b) => Number(b.raised) - Number(a.raised) || Number(b.finding) - Number(a.finding) || b.repeats - a.repeats || a.verdict.localeCompare(b.verdict));
}
