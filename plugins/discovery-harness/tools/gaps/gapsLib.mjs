/**
 * The pure half of `discovery-harness gaps`: the evidence a page candidate rests on,
 * and the candidates a run saves for the report.
 */

const okFor = (ai, id) => (ai?.results || []).filter((r) => r.question === id && !r.error);

/**
 * Per question of the set, what the week's AI answers showed: who answered without
 * naming the product, and whom they cited instead. With `history` (the ai.json records
 * of the last `gapWindowWeeks` weeks, this week's among them), also `weeksNotNamed`:
 * in how many of those weeks at least `minAssistants` assistants answered without
 * naming the product; and `searchesRun`: the web searches the assistants ran behind its
 * answers that came back in at least `minWeeks` of those weeks, most weeks first.
 */
export function questionEvidence(set, ai, { history = null, minAssistants = 0, minWeeks = 1 } = {}) {
  // A fact question asks about the product by name: its answers are the fact check's, never a gap.
  return set.questions.filter((q) => q.kind !== 'fact').map((q) => {
    const rs = okFor(ai, q.id);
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
      ...(history ? { weeksNotNamed: weeksNotNamed(history, q.id, minAssistants), searchesRun: searchesRun(history, q.id, minWeeks) } : {}),
    };
  });
}

/** In how many of the weeks' AI checks at least `minAssistants` assistants answered question `id` without naming the product. */
export function weeksNotNamed(history, id, minAssistants) {
  return history.filter((ai) => {
    const rs = okFor(ai, id);
    return rs.length > 0 && rs.filter((r) => !r.mentioned).length >= minAssistants;
  }).length;
}

/**
 * The web searches the assistants ran behind question `id`'s answers, over the weeks'
 * AI checks: [{ query, weeks, assistants }] for those that came back in at least
 * `minWeeks` weeks, most weeks first. Searches are matched without regard to case.
 */
export function searchesRun(history, id, minWeeks = 1) {
  const by = new Map();
  for (const ai of history) {
    const seen = new Set();
    for (const r of okFor(ai, id)) for (const query of r.searches || []) {
      const k = query.toLowerCase();
      const cur = by.get(k) || { query, weeks: 0, assistants: new Set() };
      cur.assistants.add(r.assistant);
      if (!seen.has(k)) {
        cur.weeks += 1;
        seen.add(k);
      }
      by.set(k, cur);
    }
  }
  return [...by.values()]
    .filter((x) => x.weeks >= minWeeks)
    .sort((a, b) => b.weeks - a.weeks || b.assistants.size - a.assistants.size || a.query.localeCompare(b.query))
    .map((x) => ({ query: x.query, weeks: x.weeks, assistants: [...x.assistants].sort() }));
}

/**
 * In how many of the search weeks (search.json records) the searches named were shown,
 * together, at least `minImpressions` times.
 */
export function weeksShown(searchWeeks, queries, minImpressions) {
  if (!queries?.length) return 0;
  return searchWeeks.filter((w) => queries.reduce((n, q) => n + ((w?.queries || []).find((x) => x.query === q)?.impressions ?? 0), 0) >= minImpressions).length;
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

/**
 * Per watched competitor, what a comparison page would rest on (part 4): whether it
 * has a record, the questions whose answers name it and not the product, the searches
 * that hold its name, and the comparison briefs written about it.
 */
export function competitorEvidence(competitors, { ai, search, records = new Map(), briefs = [], slugOf }) {
  return competitors.map((c) => {
    const rs = (ai?.results || []).filter((r) => !r.error && r.competitorsNamed.includes(c.name));
    const name = c.name.toLowerCase();
    const record = records.get(slugOf(c.name));
    return {
      name: c.name,
      domain: c.domain ?? null,
      record: record ? { lines: record.lines.length, written: record.written } : null,
      namedWithoutProduct: [...new Set(rs.filter((r) => !r.mentioned).map((r) => r.question))].sort(),
      namedBesideProduct: [...new Set(rs.filter((r) => r.mentioned).map((r) => r.question))].sort(),
      searches: (search?.queries || []).filter((q) => q.query.toLowerCase().includes(name)).map((q) => ({ query: q.query, impressions: q.impressions, position: q.position })),
      comparisons: briefs.filter((b) => b.compare && b.compare.competitor.toLowerCase() === name).map((b) => ({ slug: b.slug, route: b.route, kind: b.compare.kind })),
    };
  });
}

/**
 * The candidates a run saves: their problems, one line each. A candidate is a new page
 * (`route` directly in `articlesRoute`) or an addition to a page the site has
 * (`extend`: its route, part 5's update). A new page needs strong evidence: a question
 * at least `minAssistants` assistants answer without naming the product this week
 * (`questions`, as `questionEvidence` gives them), or searches (`searches`, their
 * words) shown at least `minImpressions` times in the newest search week (`search`, as
 * `searchEvidence` gives it); and no page added before that moved nothing (`held`).
 * Answers vary from run to run, so the bar must also have held in at least `minWeeks`
 * weeks of the window: a question's `weeksNotNamed` (as `questionEvidence` gives it
 * with its history), or the weeks of `searchWeeks` (the window's search.json records)
 * in which the candidate's searches were shown `minImpressions` times. An addition to
 * a page the site has keeps the one-week bar.
 * An empty list is a good week's answer: nothing passed the bar.
 */
export function checkCandidates(list, { max, questionIds, briefedIds, competitors = [], kinds = [], articlesRoute = null, inArticles = () => true, sitePages = null, questions = [], search = [], held = [], minAssistants = 0, minImpressions = 0, minWeeks = 1, searchWeeks = null }) {
  const errors = [];
  if (!Array.isArray(list)) return ['give a JSON list of candidates'];
  if (list.length > max) errors.push(`${list.length} candidates; a week suggests at most ${max}, and none where none passes the bar`);
  const known = sitePages ? new Set(sitePages) : null;
  if (held.length && list.some((c) => !c.extend)) for (const h of held) errors.push(`${h.route} has moved nothing: ${h.why} Rework or retire it before the site takes another new page; an addition to a page the site has ("extend") is still fine`);
  list.forEach((c, i) => {
    const at = `candidate ${i + 1}`;
    if (!c.question?.trim()) errors.push(`${at}: no question`);
    for (const q of [c.questionId, ...(c.alsoAnswers || [])].filter(Boolean)) {
      if (!questionIds.includes(q)) errors.push(`${at}: ${q} is not in the question set`);
      else if (briefedIds.includes(q)) errors.push(`${at}: ${q} has a brief already`);
    }
    if (!c.evidence?.trim()) errors.push(`${at}: no evidence`);
    if (!c.unique?.trim()) errors.push(`${at}: nothing only the product can say`);
    if (c.extend !== undefined && c.extend !== null) {
      if (!/^\/[a-z0-9/_-]*$/i.test(c.extend)) errors.push(`${at}: extend names a page by its route, such as /blog/minimum-fees`);
      else if (known && !known.has(c.extend)) errors.push(`${at}: ${c.extend} is not a page of the site`);
      if (c.competitor) errors.push(`${at}: a comparison is a page of its own, not an addition to another`);
      return;
    }
    if (!c.route || !/^\/[a-z0-9/_-]*$/i.test(c.route)) errors.push(`${at}: no route such as /blog/<slug>`);
    else if (!articlesRoute) errors.push(`${at}: the site has no articles folder set (articlesRoute): setup settles it`);
    else if (!inArticles(c.route, articlesRoute)) errors.push(`${at}: ${c.route} is not directly in the articles folder (${articlesRoute}/<slug>, one level, nothing deeper)`);
    else if (known && known.has(c.route)) errors.push(`${at}: ${c.route} is a page the site has: give it as "extend"`);
    const q = c.questionId ? questions.find((x) => x.id === c.questionId) : null;
    const strongAi = !!q && q.answers > 0 && q.notNamedBy.length >= minAssistants;
    const aiWeeks = q?.weeksNotNamed ?? (strongAi ? 1 : 0);
    const shown = (c.searches || []).reduce((n, s) => n + (search.find((x) => x.query === s)?.impressions ?? 0), 0);
    const strongSearch = shown >= minImpressions;
    const searchHeld = searchWeeks ? weeksShown(searchWeeks, c.searches, minImpressions) : strongSearch ? 1 : 0;
    for (const s of c.searches || []) if (!search.some((x) => x.query === s)) errors.push(`${at}: "${s}" is not a search of the newest search week`);
    if (!strongAi && !strongSearch) errors.push(`${at}: the evidence is too weak for a new page: fewer than ${minAssistants} assistants answer its question without naming the product${c.searches?.length ? `, and its searches were shown ${shown} times, fewer than ${minImpressions}` : ', and it names no search shown ' + minImpressions + ' times or more'}`);
    else if (!(strongAi && aiWeeks >= minWeeks) && !(strongSearch && searchHeld >= minWeeks)) errors.push(`${at}: the evidence held in one week only: a new page needs its bar met in at least ${minWeeks} of the last weeks (${strongAi ? `its question in ${aiWeeks}` : `its searches in ${searchHeld}`}). Suggest it again once it holds, or as an addition to a page the site has`);
    if (c.competitor !== undefined && c.competitor !== null) {
      if (!competitors.some((n) => n.toLowerCase() === String(c.competitor).toLowerCase())) errors.push(`${at}: ${c.competitor} is not a watched competitor`);
      if (!kinds.includes(c.comparison)) errors.push(`${at}: a comparison page is one of ${kinds.join(', ')} ("comparison")`);
    }
  });
  return errors;
}
