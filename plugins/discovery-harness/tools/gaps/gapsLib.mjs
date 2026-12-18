/**
 * The pure half of `discovery-harness gaps`: the evidence a page candidate rests on,
 * and the candidates a run saves for the report.
 */

/** Per question of the set, what the week's AI answers showed: who answered without naming the product, and whom they cited instead. */
export function questionEvidence(set, ai) {
  return set.questions.map((q) => {
    const rs = (ai?.results || []).filter((r) => r.question === q.id && !r.error);
    const instead = new Map();
    for (const r of rs.filter((x) => !x.mentioned && !x.cited)) for (const d of r.citedDomains) instead.set(d, (instead.get(d) || 0) + 1);
    return {
      id: q.id,
      kind: q.kind,
      text: q.text,
      answers: rs.length,
      named: rs.filter((r) => r.mentioned).length,
      notNamedBy: rs.filter((r) => !r.mentioned).map((r) => r.assistant),
      competitorsNamed: [...new Set(rs.flatMap((r) => r.competitorsNamed))],
      citedInstead: [...instead.entries()].sort((a, b) => b[1] - a[1]).map(([d]) => d),
    };
  });
}

/**
 * The week's searches, each with the page Google showed most for it: [{ query,
 * impressions, clicks, position, page, onHomepage }], most seen first. A search Google
 * answers with the homepage is the clearest sign that no page answers it.
 */
export function searchEvidence(search, siteUrl, limit = 30) {
  if (!search) return [];
  const home = siteUrl ? `${siteUrl.replace(/\/+$/, '')}/` : null;
  const best = new Map();
  for (const r of search.queryPages || []) {
    const cur = best.get(r.query);
    if (!cur || r.impressions > cur.impressions) best.set(r.query, r);
  }
  return (search.queries || []).slice(0, limit).map((q) => {
    const p = best.get(q.query);
    return { query: q.query, impressions: q.impressions, clicks: q.clicks, position: q.position, page: p?.page ?? null, onHomepage: !!p && !!home && p.page.replace(/\/+$/, '/') === home };
  });
}

/** The candidates a run saves: their problems, one line each. */
export function checkCandidates(list, { max, questionIds, briefedIds }) {
  const errors = [];
  if (!Array.isArray(list)) return ['give a JSON list of candidates'];
  if (list.length > max) errors.push(`${list.length} candidates; a week suggests at most ${max}`);
  list.forEach((c, i) => {
    const at = `candidate ${i + 1}`;
    if (!c.question?.trim()) errors.push(`${at}: no question`);
    if (c.questionId && !questionIds.includes(c.questionId)) errors.push(`${at}: ${c.questionId} is not in the question set`);
    if (c.questionId && briefedIds.includes(c.questionId)) errors.push(`${at}: ${c.questionId} has a brief already`);
    if (!c.evidence?.trim()) errors.push(`${at}: no evidence`);
    if (!c.unique?.trim()) errors.push(`${at}: nothing only the product can say`);
    if (!c.route || !/^\/[a-z0-9/_-]*$/i.test(c.route)) errors.push(`${at}: no route such as /blog/<slug>`);
  });
  return errors;
}
