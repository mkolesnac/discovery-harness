/**
 * A page brief: what a new page must answer and what it may say, kept in the site's
 * repository (`discovery/briefs/<slug>.md`), written by `discovery-harness brief write`
 * alone and checked by `discovery-harness brief-check`. Its form:
 *
 *   # <the question>
 *
 *   Brief for a new page of <product>'s site, written 2026-12-18. Language: en.
 *
 *   - Question: q02
 *   - Buyer: <a kind of buyer from the product record>
 *   - Route: /blog/<slug>
 *
 *   ## Searches it should win
 *   - <search> — 413 a week, Google shows <page> at 10.7
 *   ## What the answer says
 *   1. <claim> [fact: <a section of the product record>]
 *   2. <claim> [source: <address>, read 2026-12-18]
 *   ## What only <product> can say
 *   - <claim> [fact: <section>]
 *   ## What the page must not say
 *   - <claim> [fact: <section>]
 *   ## Links
 *   - To: /features/word-counts
 *   - From: /pricing
 *   ## Words for the title and description
 *   - Title: …
 *   - Description: …
 *
 * Every claim carries its basis: a section of the product record, or an outside source
 * with the date it was read. The rules (`checkBrief`, `checkPage`) are the plugin's
 * publishing rules: every claim traces to a fact or a source; no number, rating or
 * quote that is not in one; something only this product can say; a cap on volume.
 */

const CLAIM = /^(?:\d+\.|-)\s+(.+?)\s+\[(fact|source|change):\s*(.+?)\]\s*$/;

/** A URL-safe slug from a route's last part, or from the question. */
export function slugOf(route, question = '') {
  const last = (route || '').split('/').filter(Boolean).pop() || question;
  return last
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'page';
}

const basisText = (c) => (c.fact ? `[fact: ${c.fact}]` : c.change ? `[change: ${c.change.commit}, ${c.change.date}]` : `[source: ${c.source.url}, read ${c.source.read}]`);

/** A screenshot's step in a brief's words: click <selector>, type <selector> = <text>, wait <ms>, wait for <selector>. */
export function formatStep(s) {
  if ('click' in s) return `click ${s.click}`;
  if ('type' in s) return `type ${s.type} = ${s.text ?? ''}`;
  if ('waitFor' in s) return `wait for ${s.waitFor}`;
  if ('wait' in s) return `wait ${s.wait}`;
  return '?';
}

export function parseStep(t) {
  const x = t.trim();
  let m;
  if ((m = /^wait for (.+)$/.exec(x))) return { waitFor: m[1].trim() };
  if ((m = /^wait (\d+)$/.exec(x))) return { wait: Number(m[1]) };
  if ((m = /^click (.+)$/.exec(x))) return { click: m[1].trim() };
  if ((m = /^type (.+?) = (.*)$/.exec(x))) return { type: m[1].trim(), text: m[2] };
  return { unknown: x };
}

/** An article's section of a brief (part 6): what changed in the release, each claim on a commit, and the screenshots it shows. */
function formatChange(c) {
  return [
    `## What changed in ${c.release}`,
    '',
    ...c.claims.map((x, i) => `${i + 1}. ${x.text.trim()} ${basisText(x)}`),
    '',
    '## Screenshots',
    '',
    ...(c.screenshots?.length
      ? c.screenshots.map((s) => `- ${s.name}: ${s.shows.trim()} — ${s.path} at ${s.commit}${s.steps?.length ? ` — steps: ${s.steps.map(formatStep).join('; ')}` : ''}`)
      : ['- None.']),
    '',
  ];
}

function parseScreenshots(body) {
  return (body || '')
    .split('\n')
    .map((l) => /^-\s+([^:\s]+\.png):\s+(.+?)\s+—\s+(\S+)\s+at\s+([0-9a-f]{4,40})(?:\s+—\s+steps:\s+(.+))?\s*$/.exec(l.trim()))
    .filter(Boolean)
    .map((m) => ({ name: m[1], shows: m[2], path: m[3], commit: m[4], steps: m[5] ? m[5].split(/;\s*/).filter(Boolean).map(parseStep) : [] }));
}

/** The brief's text from its JSON (`brief write`'s stdin). */
export function formatBrief(b, { product, written, refreshed = null }) {
  const list = (items) => items.map((c) => `- ${c.text.trim()} ${basisText(c)}`);
  return [
    `# ${b.question.trim()}`,
    '',
    `Brief for a new page of ${product}'s site, written ${written}${refreshed ? `, refreshed ${refreshed}` : ''}. Language: ${b.language}.`,
    '',
    `- Question: ${b.questionId ?? 'none'}`,
    `- Buyer: ${b.buyer}`,
    `- Route: ${b.route}`,
    '',
    '## Searches it should win',
    '',
    ...(b.searches?.length ? b.searches.map((s) => `- ${s.query} — ${s.impressions} a week${s.page ? `, Google shows ${s.page} at ${s.position}` : ''}`) : ['- None measured yet.']),
    '',
    '## What the answer says',
    '',
    ...b.claims.map((c, i) => `${i + 1}. ${c.text.trim()} ${basisText(c)}`),
    '',
    `## What only ${product} can say`,
    '',
    ...list(b.unique || []),
    '',
    ...(b.change ? formatChange(b.change) : []),
    ...(b.compare ? formatCompare(b.compare, product) : []),
    '## What the page must not say',
    '',
    ...(b.mustNot?.length ? list(b.mustNot) : ['- Nothing beyond the product record.']),
    '',
    '## Links',
    '',
    ...(b.links?.to || []).map((r) => `- To: ${r}`),
    ...(b.links?.from || []).map((r) => `- From: ${r}`),
    ...(!b.links?.to?.length && !b.links?.from?.length ? ['- None.'] : []),
    '',
    '## Words for the title and description',
    '',
    `- Title: ${b.title ?? ''}`,
    `- Description: ${b.description ?? ''}`,
    '',
  ].join('\n');
}

const esc = (t) => t.trim().replace(/\|/g, '\\|');
const unesc = (t) => t.trim().replace(/\\\|/g, '|');

/** A comparison's section of a brief (part 4): a table, each row with both sides and their bases. */
function formatCompare(c, product) {
  const ahead = (a) => (a === 'product' ? product : a === 'competitor' ? c.competitor : 'even');
  return [
    `## How it compares with ${c.competitor}`,
    '',
    `Kind: ${c.kind}.`,
    '',
    `| What a buyer weighs | ${esc(product)} | ${esc(c.competitor)} | Ahead |`,
    '| --- | --- | --- | --- |',
    ...c.rows.map((r) => `| ${esc(r.what)} | ${esc(r.ours.text)} ${basisText(r.ours)} | ${esc(r.theirs.text)} ${basisText(r.theirs)} | ${esc(ahead(r.ahead))} |`),
    '',
    ...(c.noRowAhead ? [`- No row where ${c.competitor} is ahead: ${c.noRowAhead.trim()}`, ''] : []),
  ];
}

function parseCompare(heading, body, product) {
  if (!heading) return null;
  const competitor = heading.replace(/^How it compares with\s+/, '').trim();
  const cellClaim = (cell) => {
    const m = /^(.+?)\s+\[(fact|source):\s*(.+?)\]$/.exec(unesc(cell));
    if (!m) return { text: unesc(cell) };
    return m[2] === 'fact' ? { text: m[1], fact: m[3].trim() } : { text: m[1], source: parseSource(m[3]) };
  };
  const rows = [];
  for (const line of body.split('\n')) {
    if (!/^\|/.test(line.trim()) || /^\|\s*(What a buyer weighs|---)/.test(line.trim())) continue;
    const cells = line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/);
    if (cells.length < 4) continue;
    const who = unesc(cells[3]);
    rows.push({ what: unesc(cells[0]), ours: cellClaim(cells[1]), theirs: cellClaim(cells[2]), ahead: who === product ? 'product' : who === competitor ? 'competitor' : 'even' });
  }
  return {
    competitor,
    kind: /^Kind: ([a-z]+)\./m.exec(body)?.[1] ?? null,
    rows,
    ...(/^- No row where .+? is ahead: (.+)$/m.test(body) ? { noRowAhead: /^- No row where .+? is ahead: (.+)$/m.exec(body)[1] } : {}),
  };
}

function claimsUnder(section) {
  return (section || '')
    .split('\n')
    .map((l) => CLAIM.exec(l.trim()))
    .filter(Boolean)
    .map((m) => (m[2] === 'fact' ? { text: m[1], fact: m[3].trim() } : m[2] === 'change' ? { text: m[1], change: parseChange(m[3]) } : { text: m[1], source: parseSource(m[3]) }));
}

function parseChange(s) {
  const m = /^([0-9a-f]{4,40}),?\s+(\d{4}-\d{2}-\d{2})$/.exec(s.trim());
  return m ? { commit: m[1], date: m[2] } : { commit: s.trim().split(/[\s,]/)[0], date: null };
}

function parseSource(s) {
  const m = /^(\S+?),?\s+read\s+(\d{4}-\d{2}-\d{2})$/.exec(s.trim());
  return m ? { url: m[1], read: m[2] } : { url: s.trim().split(/[\s,]/)[0], read: null };
}

/** The brief parsed back. */
export function parseBrief(text) {
  const sec = {};
  let cur = null;
  for (const line of text.split('\n')) {
    const h = /^##\s+(.+?)\s*$/.exec(line);
    if (h) sec[(cur = h[1])] = [];
    else if (cur) sec[cur].push(line);
  }
  const get = (prefix) => {
    const key = Object.keys(sec).find((k) => k.startsWith(prefix));
    return key ? sec[key].join('\n') : '';
  };
  const compareHeading = Object.keys(sec).find((k) => k.startsWith('How it compares with')) ?? null;
  const changeHeading = Object.keys(sec).find((k) => k.startsWith('What changed in ')) ?? null;
  const field = (name) => new RegExp(`^- ${name}:\\s*(.+)$`, 'm').exec(text)?.[1]?.trim() ?? null;
  return {
    question: /^#\s+(.+)$/m.exec(text)?.[1] ?? null,
    written: /written (\d{4}-\d{2}-\d{2})/.exec(text)?.[1] ?? null,
    refreshed: /refreshed (\d{4}-\d{2}-\d{2})/.exec(text)?.[1] ?? null,
    language: /Language: ([a-z]{2})\./.exec(text)?.[1] ?? null,
    questionId: (field('Question') ?? 'none') === 'none' ? null : field('Question'),
    buyer: field('Buyer'),
    route: field('Route'),
    searches: get('Searches it should win')
      .split('\n')
      .map((l) => /^-\s+(.+?)\s+—\s+(\d+) a week/.exec(l))
      .filter(Boolean)
      .map((m) => ({ query: m[1], impressions: Number(m[2]) })),
    claims: claimsUnder(get('What the answer says')),
    unique: claimsUnder(get('What only')),
    mustNot: claimsUnder(get('What the page must not say')),
    change: changeHeading ? { release: changeHeading.replace(/^What changed in\s+/, '').trim(), claims: claimsUnder(sec[changeHeading].join('\n')), screenshots: parseScreenshots(get('Screenshots')) } : null,
    compare: parseCompare(compareHeading, compareHeading ? sec[compareHeading].join('\n') : '', /^## What only (.+) can say$/m.exec(text)?.[1] ?? null),
    links: {
      to: [...get('Links').matchAll(/^- To:\s*(\S+)/gm)].map((m) => m[1]),
      from: [...get('Links').matchAll(/^- From:\s*(\S+)/gm)].map((m) => m[1]),
    },
  };
}

/** The numbers a text states (digits, with their decimal part), each once. */
export function numbersIn(text) {
  return [...new Set([...(text || '').matchAll(/\d+(?:[.,]\d+)?/g)].map((m) => m[0].replace(',', '.')))];
}

const QUOTE = /[“„«"]([^”“"»]{12,})[”"»]/g;
const RATING = /(\d(?:[.,]\d)?\s*(?:\/\s*5|out of 5|stars?|★))|★/i;

/** Words that rank one product above all others; a comparison says them only where a sourced line does. */
export const SUPERLATIVE = /\b(best|cheapest|fastest|worst|number one|leading|the only|unbeatable)\b|#1\b/gi;

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** The ways a page may write a date: 2026-12-18, 18 December 2026, December 18, 2026, 18. 12. 2026, 18.12.2026, and the language's long form. */
export function dateForms(iso, language = 'en') {
  const [y, mo, d] = iso.split('-').map(Number);
  const forms = [iso, `${d} ${MONTHS[mo - 1]} ${y}`, `${MONTHS[mo - 1]} ${d}, ${y}`, `${d}. ${mo}. ${y}`, `${d}.${mo}.${y}`];
  try {
    forms.push(new Intl.DateTimeFormat(language, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`)));
  } catch {
    // a language Intl does not know: the forms above stand
  }
  return [...new Set(forms)];
}

/** Whether a text states a rating ("4.8 out of 5", "★"). */
export const hasRating = (text) => RATING.test(text || '');
/** Whether a text quotes someone (twelve characters or more between quotation marks). */
export const hasQuote = (text) => new RegExp(QUOTE.source).test(text || '');

/** Which section of the facts a basis names (a heading, or the start of one, case aside), or null. */
export function factSection(name, factSections) {
  const n = name.toLowerCase();
  return Object.keys(factSections).find((k) => k.toLowerCase() === n || k.toLowerCase().startsWith(n)) ?? null;
}

/**
 * One claim's problems against its basis, one line each. `where` is "claim", "only"
 * (what only the product can say) or "must not": a number in a claim or an "only"
 * resting on a fact must be in that fact; what only the product can say rests on its
 * facts; a rating or a quote never rests on a fact; a source has its address and the
 * date it was read. Shared by page briefs and mention drafts.
 */
export function claimProblems(where, c, factSections, commits = null, alsoAllowed = []) {
  const errors = [];
  const label = `${where} "${c.text.slice(0, 50)}${c.text.length > 50 ? '…' : ''}"`;
  if (c.fact) {
    const sec = factSection(c.fact, factSections);
    if (!sec) return [`${label}: the product record has no section "${c.fact}"`];
    if (where === 'only' || where === 'claim') {
      const inFact = new Set(numbersIn(factSections[sec]));
      for (const n of numbersIn(c.text)) if (!inFact.has(n)) errors.push(`${label}: ${n} is not in the record's "${sec}"`);
    }
    if (RATING.test(c.text) || QUOTE.test(c.text)) errors.push(`${label}: a rating or a quote needs an outside source, not a fact`);
    QUOTE.lastIndex = 0;
  } else if (c.source) {
    if (where === 'only') errors.push(`${label}: what only this product can say rests on its facts, not on another site`);
    if (!c.source.url || !/^https?:\/\//.test(c.source.url)) errors.push(`${label}: the source has no address`);
    if (!c.source.read || !/^\d{4}-\d{2}-\d{2}$/.test(c.source.read)) errors.push(`${label}: the source has no date it was read`);
  } else if (c.change) {
    if (where === 'only') errors.push(`${label}: what only this product can say rests on its facts, not on a commit: write the change into the product record first`);
    const k = commits ? commitNamed(commits, c.change.commit) : null;
    if (!commits) errors.push(`${label}: it rests on a commit, and there is no app source to read it from (appRoot)`);
    else if (!k) errors.push(`${label}: ${c.change.commit} is not a commit of the app`);
    else {
      if (c.change.date !== k.date) errors.push(`${label}: ${k.short} is dated ${k.date}, not ${c.change.date}`);
      const inCommit = new Set([...alsoAllowed, ...numbersIn([k.subject, k.body, ...(k.added || [])].join('\n'))]);
      for (const n of numbersIn(c.text)) if (!inCommit.has(n)) errors.push(`${label}: ${n} is not in ${k.short}`);
    }
    if (RATING.test(c.text) || QUOTE.test(c.text)) errors.push(`${label}: a rating or a quote needs an outside source, not a commit`);
    QUOTE.lastIndex = 0;
  } else errors.push(`${label}: it rests on neither a fact nor a source`);
  return errors;
}

/** The commit a short or full name points to among `commits` (Map sha → commit), or null. */
function commitNamed(commits, name) {
  if (commits.has(name)) return commits.get(name);
  const hits = [...commits.values()].filter((k) => k.sha.startsWith(name));
  return hits.length === 1 ? hits[0] : null;
}

const SHOT_NAME = /^[a-z0-9][a-z0-9-]*\.png$/;

/**
 * An article's problems (part 6): its release, its claims (each on a commit of the
 * app), and its screenshots (each of a screen the change touches, at one of those
 * commits, taken from a path of the running app).
 */
function changeProblems(c, { commits, maxScreenshots }) {
  const errors = [];
  if (!c.release?.trim()) errors.push('the article names no release');
  if (!c.claims?.length) errors.push('"What changed" holds no claim');
  for (const x of c.claims || []) if (!x.change) errors.push(`"What changed": "${x.text.slice(0, 50)}" rests on no commit`);
  const used = new Set((c.claims || []).filter((x) => x.change && commits).map((x) => commitNamed(commits, x.change.commit)?.sha).filter(Boolean));
  const shots = c.screenshots || [];
  if (shots.length > maxScreenshots) errors.push(`${shots.length} screenshots, more than an article takes (${maxScreenshots})`);
  const names = new Set();
  for (const s of shots) {
    const label = `screenshot ${s.name ?? '?'}`;
    if (!SHOT_NAME.test(s.name || '')) errors.push(`${label}: a name such as rush-fee.png (small letters, digits and dashes)`);
    if (names.has(s.name)) errors.push(`${label}: named twice`);
    names.add(s.name);
    if (!s.shows?.trim() || / — /.test(s.shows)) errors.push(`${label}: say in a few words what it shows`);
    if (!/^\/\S*$/.test(s.path || '')) errors.push(`${label}: its path "${s.path ?? ''}" is not a path of the app such as /invoices/new`);
    const k = commits && s.commit ? commitNamed(commits, s.commit) : null;
    if (!k || !used.has(k.sha)) errors.push(`${label}: it shows ${s.commit ?? 'no commit'}, which none of the claims rests on`);
    for (const st of s.steps || []) {
      if ('unknown' in st || Object.values(st).some((v) => typeof v === 'string' && /[;—]/.test(v))) errors.push(`${label}: a step is click <selector>, type <selector> = <text>, wait <milliseconds> or wait for <selector>`);
    }
  }
  return errors;
}

/**
 * The brief's problems, one line each: empty when it may be written.
 * `factSections` maps each heading of the product record to its text.
 */
export function checkBrief(b, { factSections, product, writtenThisWeek = 0, maxPerWeek = Infinity, commits = null, articlesThisWeek = 0, maxArticles = Infinity, maxScreenshots = Infinity }) {
  const errors = [];
  if (!b.question?.trim()) errors.push('the brief has no question');
  if (!b.route || !/^\/[a-z0-9/_-]*$/i.test(b.route)) errors.push(`the route "${b.route ?? ''}" is not a path such as /blog/how-to-invoice-per-word`);
  if (!b.buyer) errors.push('the brief names no buyer');
  if (!b.claims?.length) errors.push('"What the answer says" holds no claim');
  if (!b.unique?.length) errors.push(`"What only ${product} can say" is empty: without something only this product can say, there is no page`);
  const all = [...(b.claims || []).map((c) => ['claim', c]), ...(b.unique || []).map((c) => ['only', c]), ...(b.mustNot || []).map((c) => ['must not', c])];
  for (const [where, c] of all) errors.push(...claimProblems(where, c, factSections, commits));
  if (b.change) {
    // The release's own name ("v1.4.0") may be said of it.
    for (const c of b.change.claims || []) errors.push(...claimProblems('change', c, factSections, commits, numbersIn(b.change.release || '')));
    errors.push(...changeProblems(b.change, { commits, maxScreenshots }));
    if (articlesThisWeek >= maxArticles) errors.push(`${articlesThisWeek} article(s) about an app change were written this week, the most a week takes (${maxArticles})`);
  }
  if (writtenThisWeek >= maxPerWeek) errors.push(`${writtenThisWeek} brief(s) were written this week, the most a week takes (${maxPerWeek})`);
  return errors;
}

/**
 * A page's text against its brief: every number, rating and quote it states must be
 * in the brief's claims; every claim of the brief need not be on the page. Returns the
 * problems, one line each.
 */
export function checkPage(pageText, b, { what = 'the page', of = 'brief' } = {}) {
  const errors = [];
  const rows = (b.compare?.rows || []).flatMap((r) => [r.ours, r.theirs]);
  const claims = [...b.claims, ...(b.unique || []), ...rows, ...(b.change?.claims || [])].map((c) => c.text).join('\n');
  const allowed = new Set(numbersIn(claims));
  // List numbers and heading levels are not claims; nor are the dates a comparison's lines were read.
  let text = pageText.replace(/^\s*\d+[.)]\s+/gm, '').replace(/^#+\s+/gm, '');
  // An image is one of the brief's screenshots; its address is no claim.
  const shots = new Set((b.change?.screenshots || []).map((s) => s.name));
  for (const m of pageText.matchAll(/!\[[^\]]*\]\(([^)\s]+)[^)]*\)/g)) {
    const name = m[1].split('/').pop();
    if (!shots.has(name)) errors.push(`${what} shows the image ${m[1]}, which is none of the ${of}'s screenshots: every image is a screenshot of the real app the ${of} names`);
  }
  text = text.replace(/(!\[[^\]]*\])\([^)]*\)/g, '$1');
  if (b.compare) {
    const reads = [...new Set(b.compare.rows.map((r) => r.theirs?.source?.read).filter(Boolean))];
    if (new RegExp(`\\b${escapeRe(b.compare.competitor)}`, 'i').test(text)) {
      for (const d of reads) if (!dateForms(d, b.language).some((f) => text.includes(f))) errors.push(`${what} does not say when ${b.compare.competitor}'s lines were read (${d}): a comparison names the date of each`);
    }
    for (const d of reads) for (const f of dateForms(d, b.language)) text = text.split(f).join(' ');
    const sourced = rows.filter((c) => c.source).map((c) => c.text.toLowerCase()).join('\n');
    for (const m of text.matchAll(SUPERLATIVE)) if (!sourced.includes(m[0].toLowerCase())) errors.push(`${what} says "${m[0]}", which no sourced line of the ${of} says`);
  }
  for (const n of numbersIn(text)) if (!allowed.has(n)) errors.push(`${what} states ${n}, which no claim of the ${of} holds`);
  for (const m of text.matchAll(QUOTE)) if (!claims.includes(m[1])) errors.push(`${what} quotes "${m[1].slice(0, 60)}", which no claim of the ${of} holds`);
  if (RATING.test(text) && !RATING.test(claims)) errors.push(`${what} states a rating no claim of the ${of} holds`);
  return errors;
}
