/**
 * The pure half of `discovery-harness ai-check` and `rescore`: one answer scored,
 * and a week's answers gathered into the history's ai.json.
 *
 * An answer is scored on its own text and the sources it cites:
 *
 *   mentioned         the product's name, an alias or one of its domains appears in the
 *                     text (in an inflecting language, with its ending changed too)
 *   cited             one of the cited sources is on one of the product's domains
 *   position          among the products the answer names (the product and the
 *                     competitors), where the product comes, 1 for first; null when unnamed
 *   competitorsNamed  the competitors the text names (or whose domain it cites)
 *   citedDomains      every cited source's domain, once each, in the order cited
 *   citedUrls         the cited addresses on the product's own domains
 *   searches          the web searches the assistant ran to build the answer, as its
 *                     API reported them (none from an answer stored before they were kept)
 */
import { domainOf } from '../../lib/apis/assistants.mjs';
import { DEFAULTS } from '../../lib/defaults.mjs';
import { escapeRe } from '../../lib/questions.mjs';

/**
 * The first index at which any of `names` stands as a whole word in `text`, or -1. With
 * `inflect`, a name followed by up to four more letters counts too ("ve Wordbillu").
 */
export function firstMention(text, names, { inflect = false } = {}) {
  let best = -1;
  const tail = inflect ? '\\p{L}{0,4}' : '';
  for (const n of names.filter(Boolean)) {
    const m = new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRe(n)}${tail}(?=$|[^\\p{L}\\p{N}])`, 'iu').exec(text);
    if (m) {
      const at = m.index + m[1].length;
      if (best === -1 || at < best) best = at;
    }
  }
  return best;
}

const onDomain = (d, domain) => !!d && !!domain && (d === domain || d.endsWith(`.${domain}`));

/** The scoring context from the settings: the product's names and domains, the competitors, and whether names inflect. */
export function scoringContext(cfg) {
  return {
    names: [cfg.product.name, ...cfg.product.aliases],
    domains: [...new Set([...(cfg.product.domains || []), cfg.siteUrl ? domainOf(cfg.siteUrl) : null].filter(Boolean))],
    competitors: cfg.competitors.map((c) => ({ name: c.name, domain: c.domain ?? null })),
    inflect: DEFAULTS.inflectingLanguages.includes(cfg.language),
  };
}

/** One answer scored. */
export function scoreAnswer({ text, citations }, { names, domains = [], competitors, inflect = false }) {
  const citedDomains = [...new Set((citations || []).map((c) => c.domain).filter(Boolean))];
  const own = firstMention(text, [...names, ...domains], { inflect });
  const named = competitors
    .map((c) => {
      const at = firstMention(text, c.domain ? [c.name, c.domain] : [c.name], { inflect });
      return { name: c.name, at, cited: citedDomains.some((d) => onDomain(d, c.domain)) };
    })
    .filter((c) => c.at >= 0 || c.cited);
  const order = [...(own >= 0 ? [own] : []), ...named.filter((c) => c.at >= 0).map((c) => c.at)].sort((a, b) => a - b);
  return {
    mentioned: own >= 0,
    cited: citedDomains.some((d) => domains.some((own) => onDomain(d, own))),
    position: own >= 0 ? order.indexOf(own) + 1 : null,
    competitorsNamed: named.map((c) => c.name),
    citedDomains,
    citedUrls: [...new Set((citations || []).map((c) => c.url).filter((u) => u && domains.some((own) => onDomain(domainOf(u), own))))],
  };
}

/** The answers to ask: every question × assistant, those already answered this week left out unless `force`. */
export function plan({ questions, assistants, answered, force }) {
  const out = [];
  for (const q of questions) for (const a of assistants) if (force || !answered.has(`${a}/${q.id}`)) out.push({ question: q, assistant: a });
  return out;
}

/**
 * Whether the fact questions are due this week: none was answered in the `factWeeks`
 * − 1 weeks before it (`factWeeksBefore`: the weeks with a stored fact answer, this
 * week left out). A week that has fact answers already keeps asking those that failed.
 */
export function factsDue(week, factWeeksBefore, { factWeeks, shift }) {
  const from = shift(week, -(factWeeks - 1));
  return !factWeeksBefore.some((w) => w >= from && w < week);
}

/** ai.json from a week's stored answers. Fact answers stay out: `facts` reads them, and the weekly scores count buyer questions alone. */
export function aiRecord({ week, takenAt, set, answers, skipped, scoring }) {
  const results = answers
    .filter((ans) => ans.kind !== 'fact')
    .map((ans) => ({
      question: ans.questionId,
      kind: ans.kind,
      assistant: ans.assistant,
      model: ans.model,
      ...(ans.error ? { error: ans.error, mentioned: null, cited: null, position: null, competitorsNamed: [], citedDomains: [], citedUrls: [], searches: [] } : { ...scoreAnswer(ans, scoring), searches: ans.searches ?? [] }),
    }))
    .sort((a, b) => a.question.localeCompare(b.question) || a.assistant.localeCompare(b.assistant));
  return {
    week,
    takenAt,
    questionsVersion: set.version,
    product: { names: scoring.names, domains: scoring.domains },
    competitors: scoring.competitors.map((c) => c.name),
    assistants: [...new Set(results.map((r) => r.assistant))].sort(),
    skipped,
    results,
  };
}
