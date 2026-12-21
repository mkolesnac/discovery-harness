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
 *   - Also answers: q05
 *   - Buyer: <a kind of buyer from the product record>
 *   - Route: /blog/<slug>
 *
 *   ## Searches it should win
 *   - <search> — 413 a week, Google shows <page> at 10.7
 *   ## What answers it now
 *   - <address> read 2026-12-18. It lacks: <what a reader does not get there>
 *   ## What the answer says
 *   1. <claim> [fact: <a section of the product record>]
 *   2. <claim> [source: <address>, read 2026-12-18]
 *   ## What a reader gets here and not there
 *   - <claim> [fact: <section>] (a worked example, a calculation, a rule with its source)
 *   ## What only <product> can say
 *   - <claim> [fact: <section>]
 *   ## Why not a page the site has
 *   - /blog/invoice-per-word: <why it cannot hold this answer>
 *   ## What the page must not say
 *   - <claim> [fact: <section>]
 *   ## Links
 *   - To: /features/word-counts
 *   - From: /pricing
 *   ## Words for the title and description
 *   - Title: …
 *   - Description: …
 *   ## Author and dates
 *   - Author: <the author setting's name>
 *   - Role: …
 *   - Bio: …
 *   - Author page: /about (or: none yet, and what whoever builds the site makes)
 *   - Profiles: https://… (or: none)
 *   - Published: … · Last reviewed: … · Structured data: …
 *   ## From the author
 *   <the author's own words, as they gave them; only where they gave a note>
 *
 * The author is a real person the owner names (the `author` setting), never made up:
 * the brief hands the byline, the dates and the search engines' tags to whoever builds
 * the site. Merging the page's branch is the author's review, so „Last reviewed" is the
 * day the page, or its latest refresh, goes live. The note is the author's first-hand
 * word, kept as given: the page carries it word for word, and no draft rewrites it.
 *
 * Every claim carries its basis: a section of the product record, or an outside source
 * with the date it was read. The rules (`checkBrief`, `checkPage`) are the plugin's
 * publishing rules: every claim traces to a fact or a source; no number, rating or
 * quote that is not in one; something only this product can say; substance enough
 * for a page of its own (claims, outside sources, what it adds to the pages that
 * answer the question now); no new page where a page the site has could hold the
 * answer; every new page one level under the site's articles folder; a ceiling on
 * volume, never a target.
 */

const CLAIM = /^(?:\d+\.|-)\s+(.+?)\s+\[(fact|source|change|run):\s*(.+?)\]\s*$/;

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

/** A claim's basis as a brief writes it: `[fact: …]`, `[change: <commit>, <date>]`, `[run: <step>]` or `[source: <address>, read <date>]`. */
export const basisText = (c) => (c.fact ? `[fact: ${c.fact}]` : c.change ? `[change: ${c.change.commit}, ${c.change.date}]` : c.run ? `[run: ${c.run.step}]` : `[source: ${c.source.url}, read ${c.source.read}]`);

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

/** A research piece's section of a brief (part 7): the protocol and attempt it rests on, and what the research found, each claim on a step of that attempt. */
function formatResearch(r) {
  return [
    '## What the research found',
    '',
    `- Protocol: ${r.protocol}`,
    `- Attempt: ${r.attempt}`,
    ...(r.sampleLine ? [`- Sample: ${oneLine(r.sampleLine)}`] : []),
    ...(r.disclaimer ? [`- Disclaimer: ${oneLine(r.disclaimer)}`] : []),
    `- Screenshots: ${r.screenshots?.length ? r.screenshots.join(', ') : 'none'}`,
    '',
    ...(r.claims || []).map((x, i) => `${i + 1}. ${x.text.trim()} ${basisText(x)}`),
    '',
  ];
}

function parseResearch(body) {
  if (body === null) return null;
  const field = (name) => new RegExp(`^- ${name}:\\s*(.+)$`, 'm').exec(body)?.[1]?.trim() ?? null;
  const shots = field('Screenshots');
  return {
    protocol: field('Protocol'),
    attempt: field('Attempt') ? Number(field('Attempt')) : null,
    ...(field('Sample') ? { sampleLine: field('Sample') } : {}),
    ...(field('Disclaimer') ? { disclaimer: field('Disclaimer') } : {}),
    screenshots: !shots || shots === 'none' ? [] : shots.split(/,\s*/).filter(Boolean),
    claims: claimsUnder(body),
  };
}

/** The brief's text from its JSON (`brief write`'s stdin). */
export function formatBrief(b, { product, written, refreshed = null, author = null }) {
  const list = (items) => items.map((c) => `- ${c.text.trim()} ${basisText(c)}`);
  return [
    `# ${b.question.trim()}`,
    '',
    `Brief for a new page of ${product}'s site, written ${written}${refreshed ? `, refreshed ${refreshed}` : ''}. Language: ${b.language}.`,
    '',
    `- Question: ${b.questionId ?? 'none'}`,
    ...(b.alsoAnswers?.length ? [`- Also answers: ${b.alsoAnswers.join(', ')}`] : []),
    `- Buyer: ${b.buyer}`,
    `- Route: ${b.route}`,
    '',
    '## Searches it should win',
    '',
    ...(b.searches?.length ? b.searches.map((s) => `- ${s.query} — ${s.impressions} a week${s.page ? `, Google shows ${s.page} at ${s.position}` : ''}`) : ['- None measured yet.']),
    '',
    ...(b.ranksNow?.length ? ['## What answers it now', '', ...b.ranksNow.map((r) => `- ${r.url} read ${r.read}. It lacks: ${oneLine(r.lacks)}`), ''] : []),
    '## What the answer says',
    '',
    ...b.claims.map((c, i) => `${i + 1}. ${c.text.trim()} ${basisText(c)}`),
    '',
    ...(b.adds?.length ? ['## What a reader gets here and not there', '', ...list(b.adds), ''] : []),
    `## What only ${product} can say`,
    '',
    ...list(b.unique || []),
    '',
    ...(b.considered?.length ? ['## Why not a page the site has', '', ...b.considered.map((c) => `- ${c.route}: ${oneLine(c.why)}`), ''] : []),
    ...(b.change ? formatChange(b.change) : []),
    ...(b.research ? formatResearch(b.research) : []),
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
    ...(author ? formatAuthor(author) : []),
    ...(b.authorNote?.trim() ? ['## From the author', '', b.authorNote.trim(), ''] : []),
  ].join('\n');
}

/** A brief's „Author and dates": the byline, the author page, the dates and the search engines' tags, for whoever builds the site. */
function formatAuthor(a) {
  return [
    '## Author and dates',
    '',
    `- Author: ${oneLine(a.name)}`,
    `- Role: ${oneLine(a.role)}`,
    `- Bio: ${oneLine(a.bio)}`,
    a.page
      ? `- Author page: ${a.page}`
      : '- Author page: none yet. Whoever builds the site makes one from the author, role, bio and profiles above, listing the pages this author wrote, and links the byline to it.',
    `- Profiles: ${a.links?.length ? a.links.join(', ') : 'none'}`,
    '- Byline: the page shows the author\'s name and role, linked to the author page.',
    '- Published: the day this page goes live.',
    '- Last reviewed: the day this page, or its latest refresh, goes live (merging its branch is the author\'s review).',
    '- Structured data: an Article (schema.org) with the title above as its headline, datePublished and dateModified the two days above, and as its author a Person with the name, the role as jobTitle, the author page as url and the profiles as sameAs.',
    '',
  ];
}

const oneLine = (t) => String(t ?? '').replace(/\s+/g, ' ').trim();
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

/** A claim from its text and its basis as a brief writes it (`fact`, `change` or `source`, and what follows the colon). */
export const claimOf = (text, kind, value) => (kind === 'fact' ? { text, fact: value.trim() } : kind === 'change' ? { text, change: parseChange(value) } : kind === 'run' ? { text, run: { step: value.trim() } } : { text, source: parseSource(value) });

function claimsUnder(section) {
  return (section || '')
    .split('\n')
    .map((l) => CLAIM.exec(l.trim()))
    .filter(Boolean)
    .map((m) => claimOf(m[1], m[2], m[3]));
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
    alsoAnswers: (field('Also answers') ?? '').split(/[,\s]+/).filter(Boolean),
    buyer: field('Buyer'),
    route: field('Route'),
    searches: get('Searches it should win')
      .split('\n')
      .map((l) => /^-\s+(.+?)\s+—\s+(\d+) a week/.exec(l))
      .filter(Boolean)
      .map((m) => ({ query: m[1], impressions: Number(m[2]) })),
    ranksNow: get('What answers it now')
      .split('\n')
      .map((l) => /^-\s+(\S+)\s+read\s+(\d{4}-\d{2}-\d{2})\.\s+It lacks:\s+(.+)$/.exec(l.trim()))
      .filter(Boolean)
      .map((m) => ({ url: m[1], read: m[2], lacks: m[3] })),
    claims: claimsUnder(get('What the answer says')),
    adds: claimsUnder(get('What a reader gets here')),
    considered: get('Why not a page the site has')
      .split('\n')
      .map((l) => /^-\s+(\/\S*):\s+(.+)$/.exec(l.trim()))
      .filter(Boolean)
      .map((m) => ({ route: m[1], why: m[2] })),
    unique: claimsUnder(get('What only')),
    mustNot: claimsUnder(get('What the page must not say')),
    change: changeHeading ? { release: changeHeading.replace(/^What changed in\s+/, '').trim(), claims: claimsUnder(sec[changeHeading].join('\n')), screenshots: parseScreenshots(get('Screenshots')) } : null,
    research: parseResearch(sec['What the research found'] ? sec['What the research found'].join('\n') : null),
    compare: parseCompare(compareHeading, compareHeading ? sec[compareHeading].join('\n') : '', /^## What only (.+) can say$/m.exec(text)?.[1] ?? null),
    links: {
      to: [...get('Links').matchAll(/^- To:\s*(\S+)/gm)].map((m) => m[1]),
      from: [...get('Links').matchAll(/^- From:\s*(\S+)/gm)].map((m) => m[1]),
    },
    forTitle: { title: field('Title'), description: field('Description') },
    author: parseAuthor(sec['Author and dates'] ? sec['Author and dates'].join('\n') : null),
    authorNote: sec['From the author'] ? sec['From the author'].join('\n').trim() || null : null,
  };
}

function parseAuthor(body) {
  if (body === null) return null;
  const field = (name) => new RegExp(`^- ${name}:\\s*(.+)$`, 'm').exec(body)?.[1]?.trim() ?? null;
  const page = field('Author page');
  const links = field('Profiles');
  return {
    name: field('Author'),
    role: field('Role'),
    bio: field('Bio'),
    page: page && page.startsWith('/') ? page.split(/\s/)[0] : null,
    links: !links || links === 'none' ? [] : links.split(/,\s*/).filter(Boolean),
  };
}

/** A note's words as the page must carry them: blockquote marks, emphasis and spacing aside. */
const noteWords = (t) => String(t || '').replace(/^\s*>\s?/gm, '').replace(/[*_]/g, '').replace(/\s+/g, ' ').trim();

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
export function claimProblems(where, c, factSections, commits = null, alsoAllowed = [], runSteps = null) {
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
  } else if (c.run) {
    if (where === 'only') errors.push(`${label}: what only this product can say rests on its facts, not on a research run`);
    const step = runSteps?.get(c.run.step);
    if (!runSteps) errors.push(`${label}: it rests on a research run, and the brief rests on none`);
    else if (!step) errors.push(`${label}: the run has no step ${c.run.step}`);
    else {
      const inStep = new Set([...alsoAllowed, ...numbersIn(step.text)]);
      for (const n of numbersIn(c.text)) if (!inStep.has(n)) errors.push(`${label}: ${n} is not in what step ${c.run.step} recorded`);
    }
    if (QUOTE.test(c.text) && !(step && step.text.includes(new RegExp(QUOTE.source).exec(c.text)?.[1] ?? '\u0000'))) errors.push(`${label}: it quotes words step ${c.run.step} did not record`);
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

const ROUTE = /^\/[a-z0-9/_-]*$/i;
const SLUG = /^[a-z0-9][a-z0-9-]*$/;
const norm = (r) => (r || '').replace(/\/+$/, '') || '/';

/** Whether a route sits directly in the site's articles folder: `/blog/<slug>`, one level, nothing deeper. */
export function inArticles(route, articlesRoute) {
  if (!route || !articlesRoute) return false;
  const base = norm(articlesRoute);
  const prefix = base === '/' ? '/' : `${base}/`;
  if (!route.startsWith(prefix)) return false;
  return SLUG.test(route.slice(prefix.length));
}

/**
 * The brief's problems, one line each: empty when it may be written.
 * `factSections` maps each heading of the product record to its text. A new page
 * (`newPage`, every brief but a refresh) is held to more: its route sits directly in
 * `articlesRoute`; it names the pages of the site that came closest (`considered`,
 * each one of `sitePages` where the run's evidence lists them) and why none could hold
 * the answer; no page added before has moved nothing (`held`); and the ceiling over
 * the last `windowWeeks` weeks (`pagesInWindow` of `maxNewPages`, `articlesInWindow`
 * of `maxArticles`) has room. A ceiling is never a target: no rule asks for a page.
 */
export function checkBrief(b, {
  factSections,
  product,
  newPage = true,
  articlesRoute = null,
  sitePages = null,
  held = [],
  pagesInWindow = 0,
  maxNewPages = Infinity,
  windowWeeks = 1,
  minClaims = 1,
  minSourced = 0,
  commits = null,
  articlesInWindow = 0,
  maxArticles = Infinity,
  maxScreenshots = Infinity,
  questionIds = null,
  runSteps = null,
  author,
  maxNoteChars = Infinity,
}) {
  const errors = [];
  // `author` undefined: not checked here; null: the settings name nobody.
  if (author === null) errors.push('nobody is named as the page\'s author (the author setting): the owner gives a real person\'s name, role and bio once, and the plugin never makes one up');
  if (b.authorNote !== undefined && b.authorNote !== null) {
    const note = String(b.authorNote).trim();
    if (!note) errors.push('the author\'s note is empty: leave it out where the author gave none');
    if (note.length > maxNoteChars) errors.push(`the author's note is ${note.length} characters, more than a note takes (${maxNoteChars})`);
    if (/^#/m.test(note)) errors.push('the author\'s note holds a heading: it is a few sentences of their own, not a section');
    if (/\[(fact|source|change|run):/.test(note)) errors.push('the author\'s note rests on nothing but their own word: it carries no [fact: …] or [source: …]');
  }
  if (!b.question?.trim()) errors.push('the brief has no question');
  if (!b.route || !ROUTE.test(b.route)) errors.push(`the route "${b.route ?? ''}" is not a path such as /blog/how-to-invoice-per-word`);
  if (!b.buyer) errors.push('the brief names no buyer');
  if (!b.claims?.length) errors.push('"What the answer says" holds no claim');
  if (!b.unique?.length) errors.push(`"What only ${product} can say" is empty: without something only this product can say, there is no page`);
  const all = [
    ...(b.claims || []).map((c) => ['claim', c]),
    ...(b.adds || []).map((c) => ['adds', c]),
    ...(b.unique || []).map((c) => ['only', c]),
    ...(b.mustNot || []).map((c) => ['must not', c]),
  ];
  for (const [where, c] of all) errors.push(...claimProblems(where === 'adds' ? 'claim' : where, c, factSections, commits, [], runSteps).map((e) => (where === 'adds' ? e.replace(/^claim /, 'what it adds ') : e)));
  if (questionIds) for (const q of [b.questionId, ...(b.alsoAnswers || [])].filter(Boolean)) if (!questionIds.includes(q)) errors.push(`${q} is not a question of the set`);

  // Substance: enough to stand as a page, more than the pages that answer it now.
  const rows = (b.compare?.rows || []).map((r) => r.theirs).filter(Boolean);
  // A comparison's rows and an article's changes are part of what the page says.
  const said = (b.claims?.length ?? 0) + (b.change?.claims?.length ?? 0) + (b.compare?.rows?.length ?? 0) + (b.research?.claims?.length ?? 0);
  if (said < minClaims) errors.push(`the page says ${said} thing(s); a page of its own says ${minClaims} at least, or it is a paragraph for a page the site has`);
  // A claim on a public page the research read, kept as it was that day, is sourced too.
  const readOnRun = (c) => c.run && runSteps?.get(c.run.step)?.kind === 'read';
  const sourced = [...(b.claims || []), ...rows, ...(b.research?.claims || [])].filter((c) => c.source || readOnRun(c)).length;
  if (sourced < minSourced) errors.push(`${sourced} claim(s) rest on an outside source; a page holds ${minSourced} at least, so it says more about the reader's problem than about ${product}`);
  if (!b.ranksNow?.length) errors.push('"What answers it now" is empty: read the pages the assistants cite and Google shows for the question, and say what each lacks');
  for (const r of b.ranksNow || []) {
    const at = `"What answers it now": ${r.url ?? 'a page'}`;
    if (!r.url || !/^https?:\/\//.test(r.url)) errors.push(`${at} has no address`);
    if (!r.read || !/^\d{4}-\d{2}-\d{2}$/.test(r.read)) errors.push(`${at} has no date it was read`);
    if (!String(r.lacks ?? '').trim()) errors.push(`${at} does not say what it lacks`);
  }
  if (!b.adds?.length) errors.push('"What a reader gets here and not there" is empty: a page that adds nothing to what answers the question now is filler');

  if (newPage) {
    if (!articlesRoute) errors.push('the site has no articles folder set (articlesRoute): setup settles it');
    else if (b.route && !inArticles(b.route, articlesRoute)) errors.push(`the route ${b.route} is not directly in the articles folder: a new page goes at ${norm(articlesRoute) === '/' ? '' : norm(articlesRoute)}/<slug>, one level, nothing deeper`);
    const known = sitePages ? new Set(sitePages.map(norm)) : null;
    if (known && b.route && known.has(norm(b.route))) errors.push(`${b.route} is a page the site has already: update it (a tuning brief, kind update) rather than brief it again`);
    const others = known ? [...known].filter((r) => r !== '/') : null;
    if (!b.considered?.length && (others === null || others.length)) errors.push('"Why not a page the site has" is empty: name the pages of the site closest to the question and why none can hold the answer');
    for (const c of b.considered || []) {
      if (!c.route || !ROUTE.test(c.route)) errors.push(`"Why not a page the site has": "${c.route ?? ''}" is not a path`);
      else if (known && !known.has(norm(c.route))) errors.push(`"Why not a page the site has": ${c.route} is not a page of the site`);
      if (!String(c.why ?? '').trim()) errors.push(`"Why not a page the site has": ${c.route ?? 'a page'} says not why`);
    }
    for (const h of held) errors.push(`${h.route} has moved nothing: ${h.why} Rework or retire it before the site takes another new page`);
    if (pagesInWindow >= maxNewPages) errors.push(`${pagesInWindow} new page(s) were briefed in the last ${windowWeeks} week(s), the ceiling (${maxNewPages}); the ceiling is the most, never a target`);
  }
  if (b.research) {
    if (!b.research.claims?.length) errors.push('"What the research found" holds no claim');
    for (const c of b.research.claims || []) {
      if (!c.run) errors.push(`"What the research found": "${c.text.slice(0, 50)}" rests on no step of the run`);
      else errors.push(...claimProblems('research', c, factSections, null, [], runSteps));
    }
    if (!b.questionId) errors.push('a research piece answers a buyer question of the set (questionId)');
  }
  if (b.change) {
    // The release's own name ("v1.4.0") may be said of it.
    for (const c of b.change.claims || []) errors.push(...claimProblems('change', c, factSections, commits, numbersIn(b.change.release || '')));
    errors.push(...changeProblems(b.change, { commits, maxScreenshots }));
    if (!b.questionId) errors.push('an article about an app change answers a buyer question of the set (questionId): without one, the change goes in the changelog alone');
    if (!b.change.screenshots?.length) errors.push('an article about an app change shows the change at work in at least one screenshot of the real app');
    if (newPage && articlesInWindow >= maxArticles) errors.push(`${articlesInWindow} article(s) about an app change were briefed in the last ${windowWeeks} week(s), the ceiling (${maxArticles})`);
  }
  return errors;
}

const WORD = /[\p{L}\p{N}]+/gu;
const stemOf = (w) => w.slice(0, Math.max(5, w.length - 2));

/**
 * Whether a page's text says what a claim says, near enough: at least half the claim's
 * words of five letters or more are on the page (a word that starts as it does counts).
 * A claim with fewer than two such words is taken as said.
 */
export function says(pageText, claimText) {
  const words = [...new Set((claimText.toLowerCase().match(WORD) || []).filter((w) => w.length >= 5))];
  if (words.length < 2) return true;
  const page = (pageText.toLowerCase().match(WORD) || []);
  const hit = words.filter((w) => page.some((p) => p.startsWith(stemOf(w)))).length;
  return hit * 2 >= words.length;
}

/**
 * A page's text against its brief: every number, rating and quote it states must be
 * in the brief's claims; every claim of the brief need not be on the page. Returns the
 * problems, one line each.
 */
export function checkPage(pageText, b, { what = 'the page', of = 'brief' } = {}) {
  const errors = [];
  const rows = (b.compare?.rows || []).flatMap((r) => [r.ours, r.theirs]);
  // The author's note is their own first-hand word: what it states, the page may state.
  const claims = [...b.claims, ...(b.adds || []), ...(b.unique || []), ...rows, ...(b.change?.claims || []), ...(b.research?.claims || []), ...(b.authorNote ? [{ text: b.authorNote }] : [])].map((c) => c.text).join('\n');
  const allowed = new Set(numbersIn(claims));
  // List numbers and heading levels are not claims; nor are the dates a comparison's lines were read.
  let text = pageText.replace(/^\s*\d+[.)]\s+/gm, '').replace(/^#+\s+/gm, '');
  // An image is one of the brief's screenshots; its address is no claim.
  const shots = new Set([...(b.change?.screenshots || []).map((s) => s.name), ...(b.research?.screenshots || [])]);
  for (const m of pageText.matchAll(/!\[[^\]]*\]\(([^)\s]+)[^)]*\)/g)) {
    const name = m[1].split('/').pop();
    if (!shots.has(name)) errors.push(`${what} shows the image ${m[1]}, which is none of the ${of}'s screenshots: every image is a screenshot of the real app the ${of} names`);
  }
  if (b.authorNote && !noteWords(pageText).includes(noteWords(b.authorNote))) errors.push(`${what} does not carry the author's note word for word: it is their own, and no draft rewrites it ("${noteWords(b.authorNote).slice(0, 60)}")`);
  if (b.research?.disclaimer && !says(pageText, b.research.disclaimer)) errors.push(`${what} does not say that it is not legal advice: "${b.research.disclaimer.slice(0, 60)}"`);
  if (b.research?.sampleLine && !says(pageText, b.research.sampleLine)) errors.push(`${what} does not say what its sample is: "${b.research.sampleLine.slice(0, 60)}"`);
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
  for (const [heading, list] of [['what only the product can say', b.unique || []], ['what the page adds', b.adds || []]]) {
    for (const c of list) if (!says(pageText, c.text)) errors.push(`${what} leaves out ${heading}: "${c.text.slice(0, 60)}${c.text.length > 60 ? '…' : ''}": it is why the page exists`);
  }
  for (const m of text.matchAll(QUOTE)) if (!claims.includes(m[1])) errors.push(`${what} quotes "${m[1].slice(0, 60)}", which no claim of the ${of} holds`);
  if (RATING.test(text) && !RATING.test(claims)) errors.push(`${what} states a rating no claim of the ${of} holds`);
  return errors;
}
