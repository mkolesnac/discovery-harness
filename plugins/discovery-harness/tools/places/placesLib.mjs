/**
 * The pure half of `discovery-harness places`: the pages AI assistants cite when they
 * answer a buyer question without naming the product, ranked, each with the kind of
 * place it is and whether a draft exists for it.
 */
import { MENTION_KINDS, PLATFORMS } from '../../lib/defaults.mjs';
import { addDays } from '../../lib/weeks.mjs';
import { domainOf, onSite, placeKey } from '../../lib/mention.mjs';

/** The kind of place a domain is on, from the table of well-known platforms: thread, listing, never or unknown. */
export function kindOf(domain, platforms = PLATFORMS) {
  for (const [kind, sites] of Object.entries(platforms)) if (sites.some((s) => onSite(domain, s))) return kind;
  return 'unknown';
}

/**
 * The places, most cited first. `weeks` is [{ week, ai, answers }]: each week's scored
 * results and its raw answers. An answer counts where it neither names nor cites the
 * product. A citation counts unless it is on the product's own domains or a
 * competitor's, on a platform of kind `never`, or set aside (`skipped`, place keys).
 * A citation with no page address of its own (an assistant that cites through a
 * redirect) counts for its site alone, as `site:<domain>`.
 */
export function rankPlaces({ weeks, questions = [], ownDomains = [], competitorDomains = [], skipped = [], mentions = [], platforms = PLATFORMS, today, siteDays }) {
  const text = new Map(questions.map((q) => [q.id, q.text]));
  const places = new Map();
  for (const { week, ai, answers } of weeks) {
    const scored = new Map((ai?.results || []).map((r) => [`${r.question}/${r.assistant}`, r]));
    for (const a of answers) {
      const r = scored.get(`${a.questionId}/${a.assistant}`);
      if (!r || r.error || r.mentioned || r.cited) continue;
      const seen = new Set();
      for (const c of a.citations || []) {
        const domain = c.domain ?? domainOf(c.url);
        if (!domain) continue;
        if ([...ownDomains, ...competitorDomains].some((d) => onSite(domain, d))) continue;
        const kind = kindOf(domain, platforms);
        if (kind === 'never') continue;
        const direct = domainOf(c.url) === domain;
        const key = direct ? placeKey(c.url) : `site:${domain}`;
        if (!key || skipped.includes(key) || seen.has(key)) continue;
        seen.add(key);
        const p = places.get(key) ?? { key, url: direct ? c.url : null, domain, title: direct ? c.title ?? null : null, kind, answers: 0, assistants: new Set(), questions: new Set(), weeks: new Set() };
        p.answers += 1;
        p.assistants.add(a.assistant);
        p.questions.add(a.questionId);
        p.weeks.add(week);
        places.set(key, p);
      }
    }
  }
  const since = today && siteDays ? addDays(today, -siteDays) : null;
  return [...places.values()]
    .map((p) => {
      const drafts = mentions.filter((m) => m.place.key === p.key || placeKey(m.place.url) === p.key);
      const busy = since ? mentions.find((m) => m.kind !== 'review-request' && m.written >= since && onSite(domainOf(m.place.url), p.domain.split('.').slice(-2).join('.'))) : null;
      return {
        key: p.key,
        url: p.url,
        domain: p.domain,
        title: p.title,
        kind: p.kind,
        assistants: [...p.assistants].sort(),
        answers: p.answers,
        questions: [...p.questions].sort().map((id) => ({ id, text: text.get(id) ?? null })),
        weeks: [...p.weeks].sort(),
        drafts: drafts.map((m) => ({ slug: m.slug, kind: m.kind, status: m.status })),
        siteBusyUntil: busy ? addDays(busy.written, siteDays) : null,
      };
    })
    .sort((a, b) => b.assistants.length - a.assistants.length || b.answers - a.answers || b.questions.length - a.questions.length || a.key.localeCompare(b.key));
}

/** The week's picks: their problems, one line each. */
export function checkPicks(list, { max, places }) {
  if (!Array.isArray(list)) return ['give a JSON list of picks'];
  const errors = [];
  if (list.length > max) errors.push(`${list.length} picks; a week drafts at most ${max}`);
  list.forEach((p, i) => {
    const at = `pick ${i + 1}`;
    const key = p.url ? placeKey(p.url) : null;
    // A place cited only by its site (through a redirect) is picked by a page of that site.
    const place = places.find((x) => x.key === key) ?? places.find((x) => x.key.startsWith('site:') && onSite(domainOf(p.url), x.domain));
    if (!place) errors.push(`${at}: ${p.url ?? 'no address'} is not among the places the answers cite`);
    else {
      if (place.drafts.some((d) => d.kind === p.kind)) errors.push(`${at}: this place has a ${p.kind} draft already`);
      if (place.siteBusyUntil && p.kind !== 'review-request') errors.push(`${at}: ${place.domain} had a draft lately; it takes another from ${place.siteBusyUntil}`);
    }
    // A correction answers a wrong claim the fact check found (`facts`), never a place the answers cite.
    const kinds = MENTION_KINDS.filter((k) => k !== 'correction');
    if (!kinds.includes(p.kind)) errors.push(`${at}: the kind "${p.kind ?? ''}" is none of ${kinds.join(', ')}`);
    if (!p.evidence?.trim()) errors.push(`${at}: no evidence`);
  });
  return errors;
}
