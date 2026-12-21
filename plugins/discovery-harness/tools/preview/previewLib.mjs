/**
 * The pure half of `discovery-harness preview`: what a dry run of the weekly run's
 * choice of pages is judged from, and its one-screen summary. Nothing here writes.
 */

/** Each question with what the newest AI check says of it, or `measured: false` before any. */
export function questionsOf(set, ai, minAssistants) {
  if (!set) return null;
  return set.questions.filter((q) => q.kind !== 'fact').map((q) => {
    const rs = (ai?.results || []).filter((r) => r.question === q.id && !r.error);
    const notNaming = [...new Set(rs.filter((r) => !r.mentioned).map((r) => r.assistant))];
    return {
      id: q.id,
      kind: q.kind,
      text: q.text,
      measured: rs.length > 0,
      assistantsNotNaming: notNaming,
      passesAssistantBar: notNaming.length >= minAssistants,
      competitorsNamed: [...new Set(rs.flatMap((r) => r.competitorsNamed || []))],
      citedInstead: [...new Set(rs.filter((r) => !r.mentioned && !r.cited).flatMap((r) => r.citedDomains || []))],
    };
  });
}

/** The searches of the newest final week, most seen first: [{ query, impressions, page }]. */
export function searchesOf(search, limit = 30) {
  if (!search) return [];
  const best = new Map();
  for (const r of search.queryPages || []) {
    const cur = best.get(r.query);
    if (!cur || r.impressions > cur.impressions) best.set(r.query, r);
  }
  return [...best.values()].sort((a, b) => b.impressions - a.impressions).slice(0, limit).map((r) => ({ query: r.query, impressions: r.impressions, page: r.page ?? null }));
}

/**
 * What stands in the way of a real run's new page this week: the reasons a preview's
 * topics would wait, each in plain words. Empty where a weekly run could brief one now.
 */
export function waitsOn({ settingsFrom, questionsSaved, measured, searchConnected, held, left }) {
  const out = [];
  if (settingsFrom !== 'file') out.push('the project is not set up yet: the first weekly run writes the settings, the product record and the question set with the owner');
  else if (!questionsSaved) out.push('there is no question set yet: the first weekly run drafts it with the owner');
  if (!measured) out.push('no AI check has run yet: a new page needs assistants that answer its question without naming the product');
  if (!searchConnected) out.push('no search data yet: Search Console is not connected, or the site is not live');
  if (held > 0) out.push(`${held} page(s) added before moved nothing: no new page until each is reworked or retired`);
  if (left <= 0) out.push('the ceiling on new pages is spent for this window');
  return out;
}

/** The preview as a few lines for a person; `--json` prints the whole of it. */
export function previewText(p) {
  const lines = [];
  lines.push(`${p.product.name ?? 'The product (no product record yet)'}: a preview, nothing written`);
  lines.push(`settings: ${p.settingsFrom === 'file' ? 'from discovery-harness.json' : 'worked out as setup would, not written'}; language ${p.language ?? 'not known yet'}, regions ${(p.regions || []).join(', ') || 'not known yet'}`);
  lines.push(`product record: ${p.product.saved ? 'saved' : 'none yet: a run drafts it from the README, the manifest and the docs'}`);
  lines.push(`question set: ${p.questions ? `${p.questions.length} question(s), ${p.questions.filter((q) => q.measured).length} measured` : 'none yet: a run drafts it from the product record'}`);
  lines.push(`site pages read from ${p.pagesFrom}: ${p.pages.length}`);
  lines.push(`new pages: at most ${p.ceiling.maxNewPages} every ${p.ceiling.weeks} weeks, ${p.ceiling.left} left now, a ceiling and never a target`);
  for (const w of p.waitsOn) lines.push(`waits on: ${w}`);
  lines.push('the topics themselves are the skill\'s judgment: /discovery-harness:preview lists them');
  return lines.join('\n');
}
