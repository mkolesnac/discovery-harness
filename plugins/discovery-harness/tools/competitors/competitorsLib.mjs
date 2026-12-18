/**
 * The pure half of `discovery-harness competitors`: products the answers name that
 * nobody watches, and a record's lines with their age and what the last check found.
 */
import { daysBetween, lineKey } from '../../lib/competitor.mjs';
import { ASSISTANTS, PLATFORMS } from '../../lib/defaults.mjs';
import { domainOf, onSite } from '../../lib/mention.mjs';

/**
 * Products the answers name that are neither the product nor a watched competitor,
 * most named first. A name counts only where the same answer cites a site of its own
 * (a domain one of whose parts is the name, `quillbill.example` for Quillbill), so a
 * capitalised word is never taken for a product on its own. In a language that changes
 * a name's ending, the name may carry up to four more letters. `answers` are raw
 * answers ({ assistant, questionId, text, citations }).
 */
export function namedNotWatched(answers, { names = [], competitors = [], ownDomains = [], inflect = false, platforms = PLATFORMS }) {
  const known = new Set([...names, ...competitors.map((c) => c.name), ...Object.values(ASSISTANTS).map((a) => a.label)].map((n) => n.toLowerCase()));
  const skipDomains = [...ownDomains, ...competitors.map((c) => c.domain).filter(Boolean), ...Object.values(platforms).flat()];
  const found = new Map();
  for (const a of answers) {
    if (a.error || !a.text) continue;
    const labels = new Map();
    for (const c of a.citations || []) {
      const d = c.domain ?? domainOf(c.url);
      if (!d || skipDomains.some((s) => onSite(d, s))) continue;
      // Every part of the address but its last (quillbill in app.quillbill.example).
      for (const label of d.split('.').slice(0, -1)) if (label.length >= 3 && !['www', 'app'].includes(label)) labels.set(label, d.split('.').slice(-2).join('.'));
    }
    if (!labels.size) continue;
    const seen = new Set();
    for (const m of a.text.matchAll(/\b[A-Z][\p{L}0-9]{2,}\b/gu)) {
      const word = m[0];
      const low = word.toLowerCase();
      const label = [...labels.keys()].find((l) => low === l || (inflect && low.startsWith(l) && low.length - l.length <= 4));
      if (!label) continue;
      const name = inflect ? word.slice(0, label.length) : word;
      if (known.has(name.toLowerCase()) || seen.has(label)) continue;
      seen.add(label);
      const f = found.get(label) ?? { name, domain: labels.get(label), answers: 0, assistants: new Set(), questions: new Set() };
      f.answers += 1;
      f.assistants.add(a.assistant);
      f.questions.add(a.questionId);
      found.set(label, f);
    }
  }
  return [...found.values()]
    .map((f) => ({ ...f, assistants: [...f.assistants].sort(), questions: [...f.questions].sort() }))
    .sort((a, b) => b.answers - a.answers || a.name.localeCompare(b.name));
}

/** A record's lines as `show` gives them: each with its age in days and the newest check's state. */
export function linesWithState(record, check, today) {
  const states = new Map((check?.lines || []).filter((s) => s.slug === record.slug).map((s) => [`${s.text.trim()}\u0000${s.url}`, s]));
  return record.lines.map((l) => {
    const s = states.get(lineKey(l));
    return { section: l.section, text: l.text, url: l.source.url, read: l.source.read, ageDays: daysBetween(l.source.read, today), state: s && s.read === l.source.read ? s.state : 'not checked yet', ...(s?.missing?.length ? { missing: s.missing } : {}) };
  });
}
