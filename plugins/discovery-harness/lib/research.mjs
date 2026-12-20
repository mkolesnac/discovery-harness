/**
 * Original research (part 7): a tutorial whose every step was run, a case study of the
 * product on one sample, before and after, a study that answers a question near the
 * product's subject by an experiment or a survey of public pages, or an analysis of
 * real past cases from public records. Each piece starts as a research protocol, kept in
 * the site's repository (`discovery/research/<slug>.md`), written by `discovery-harness
 * research protocol` alone and approved by the owner before anything runs. Its form:
 *
 *   # How to bill a rush job in Wordbill, step by step
 *
 *   Research protocol for Wordbill's site, written 2026-12-17. Kind: tutorial. Language: en.
 *
 *   - Question: q02
 *   - Route: /blog/rush-job-walkthrough
 *   - Approved: not yet                     (or: 2026-12-18, protocol 1a2b3c4d5e6f)
 *
 *   ## Why it is worth it        the evidence, in one line
 *   ## What answers it now       each page read, and what it lacks
 *   ## What only a run can show  what first-hand material the run gives
 *   ## Method                    how the run answers the question
 *   ## The sample                own, made for the purpose, or shown with permission
 *   ## Variants                  a study's variants, every one named before the run
 *   ## Steps                     what each step does, and what it runs
 *   ## What is measured          a study's measures, named before the run
 *   ## Whom it is about          an analysis's organisations, and how it treats people
 *   ## Limits                    steps, minutes a step, money for model calls
 *   ## The protocol as the run reads it   the same, as JSON
 *
 * The JSON block is what the run reads; the sections above it say the same in words
 * for the owner. The approval names the protocol's fingerprint: a protocol changed
 * after the owner approved it is no longer approved.
 */
import { createHash } from 'node:crypto';

import { ASSISTANTS, RECORD_KINDS, RESEARCH_KINDS, SAMPLE_KINDS } from './defaults.mjs';
import { formatStep, parseStep } from './brief.mjs';

const ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
const SHOT_NAME = /^[a-z0-9][a-z0-9-]*\.png$/;
const FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const ROUTE = /^\/[a-z0-9/_-]*$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** What a step does: run a command, run one of the settings' sample commands, ask a model, read a public page, or take a screenshot. */
export function stepKind(s) {
  const kinds = ['command', 'sample', 'ask', 'read', 'shoot'].filter((k) => s && s[k] !== undefined && s[k] !== null);
  return kinds.length === 1 ? kinds[0] : null;
}

/** The protocol's fields the fingerprint covers: everything the owner approves (not where it is kept, nor when). */
function approvable(p) {
  const { approved, written, slug, path, text, ...rest } = p;
  return rest;
}

/** A stable JSON text: keys in order, at every level. */
function stable(v) {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`;
  return JSON.stringify(v);
}

/** The protocol's fingerprint: 12 hex characters of the SHA-256 of what the owner approves. */
export function fingerprint(p) {
  return createHash('sha256').update(stable(approvable(p))).digest('hex').slice(0, 12);
}

/** Whether the protocol stands approved: approved, and unchanged since. */
export function isApproved(p) {
  return !!p.approved?.date && p.approved.fingerprint === fingerprint(p);
}

const oneLine = (t) => String(t ?? '').replace(/\s+/g, ' ').trim();

/** A step in the protocol's words. */
export function stepLine(s) {
  const k = stepKind(s);
  const what = k === 'command' ? `runs \`${oneLine(s.command)}\``
    : k === 'sample' ? `runs the sample command "${s.sample}" on ${s.input ? `\`${oneLine(s.input)}\`` : 'no input'}`
    : k === 'ask' ? `asks ${ASSISTANTS[s.ask]?.label ?? s.ask}${s.model ? ` (${s.model})` : ''} the prompt below${s.save ? `, saving the answer as ${s.save}` : ''}`
    : k === 'read' ? `reads ${s.read.url}${s.read.record ? ` (${s.read.record === 'organisation' ? "the organisation's own statement" : `a public record: ${s.read.record}`})` : ''}${s.read.find?.length ? `, looking for ${s.read.find.map((f) => `"${oneLine(f)}"`).join(', ')}` : ''}`
    : k === 'shoot' ? `takes ${s.shoot.name} of ${s.shoot.step ? `${s.shoot.file ?? 'index.html'} from step ${s.shoot.step}` : s.shoot.path ? `the app at ${s.shoot.path}` : s.shoot.url}${s.shoot.steps?.length ? ` (${s.shoot.steps.map(formatStep).join('; ')})` : ''}`
    : 'does nothing the run knows';
  return `${s.id}${s.variant ? ` [${s.variant}]` : ''}: ${oneLine(s.does)}. It ${what}.`;
}

/** The protocol's text from its JSON. */
export function formatProtocol(p, { product }) {
  const lim = p.limits || {};
  const sample = p.sample
    ? `${p.sample.kind === 'own' ? "The owner's own" : p.sample.kind === 'made' ? 'Made for this piece, and labelled as a sample on the page' : 'Shown with permission'}: ${oneLine(p.sample.what)}${p.sample.permission ? ` (permission: ${oneLine(p.sample.permission)})` : ''}.`
    : 'None.';
  return [
    `# ${oneLine(p.title)}`,
    '',
    `Research protocol for ${product}'s site, written ${p.written}. Kind: ${p.kind}. Language: ${p.language}.`,
    '',
    `- Question: ${p.questionId ?? 'none'}`,
    `- Route: ${p.route}`,
    `- Approved: ${p.approved?.date ? `${p.approved.date}, protocol ${p.approved.fingerprint}` : 'not yet'}`,
    '',
    '## Why it is worth it',
    '',
    oneLine(p.evidence),
    '',
    '## What answers it now',
    '',
    ...(p.ranksNow || []).map((r) => `- ${r.url} read ${r.read}. It lacks: ${oneLine(r.lacks)}`),
    '',
    '## What only a run can show',
    '',
    oneLine(p.firstHand),
    '',
    '## Method',
    '',
    String(p.method ?? '').trim(),
    '',
    '## The sample',
    '',
    sample,
    '',
    ...(p.variants?.length ? ['## Variants', '', ...p.variants.map((v) => `- ${v.id}: ${oneLine(v.label)}`), ''] : []),
    '## Steps',
    '',
    ...(p.steps || []).flatMap((s, i) => [`${i + 1}. ${stepLine(s)}`, ...(s.ask && s.prompt ? ['', '   ```text', ...String(s.prompt).split('\n').map((l) => `   ${l}`), '   ```', ''] : [])]),
    '',
    ...(p.measures?.length ? ['## What is measured', '', ...p.measures.map((m) => `- ${oneLine(m)}`), ''] : []),
    ...(p.kind === 'analysis' ? ['## Whom it is about', '', ...(p.subjects || []).map((x) => `- ${oneLine(x.name)}, as the record read in step ${x.step} names it`), '', `People: ${oneLine(p.people)}`, ''] : []),
    '## Limits',
    '',
    `- At most ${lim.steps} step(s) run, each stopped after ${lim.minutes} minute(s).`,
    `- At most $${lim.usd} of model calls the plugin makes itself; it counts each call and stops before the limit.`,
    ...(lim.estimate ? [`- The owner's own commands spend on the owner's own accounts, which the plugin cannot see: ${oneLine(lim.estimate)}`] : []),
    ...(p.dependsOn?.length ? ['', `The steps depend on these files of the app: ${p.dependsOn.join(', ')}.`] : []),
    '',
    '## The protocol as the run reads it',
    '',
    '```json',
    JSON.stringify(approvable(p), null, 2),
    '```',
    '',
  ].join('\n');
}

/** The protocol parsed back: its JSON, with the day it was written and its approval. */
export function parseProtocol(text) {
  const m = /## The protocol as the run reads it\s+```json\n([\s\S]*?)\n```/.exec(text);
  let p = {};
  try {
    p = m ? JSON.parse(m[1]) : {};
  } catch {
    p = {};
  }
  const approved = /^- Approved:\s*(\d{4}-\d{2}-\d{2}), protocol ([0-9a-f]{12})\s*$/m.exec(text);
  return {
    ...p,
    written: /written (\d{4}-\d{2}-\d{2})/.exec(text)?.[1] ?? null,
    approved: approved ? { date: approved[1], fingerprint: approved[2] } : null,
  };
}

/** The protocol's text with its approval set to `date` (and the fingerprint it has now). */
export function approveText(text, date) {
  const p = parseProtocol(text);
  return text.replace(/^- Approved:.*$/m, `- Approved: ${date}, protocol ${fingerprint(p)}`);
}

/** Whether a route sits directly in the articles folder (one level). */
function directlyIn(route, articlesRoute) {
  const base = (articlesRoute || '').replace(/\/+$/, '');
  const prefix = base ? `${base}/` : '/';
  return !!route && route.startsWith(prefix) && /^[a-z0-9][a-z0-9-]*$/.test(route.slice(prefix.length));
}

/** The limits a protocol runs under: its own, each at most the plugin's. */
export function limitsOf(p, max) {
  const l = p.limits || {};
  return { steps: l.steps ?? max.steps, minutes: l.minutes ?? max.minutes, usd: l.usd ?? max.usd };
}

/**
 * The protocol's problems, one line each: empty when it may be written. A protocol says
 * before anything runs what the piece asks, how it answers, on what sample, with which
 * variants and measures, and under which limits; it answers a buyer question of the set
 * with evidence; its page sits directly in the articles folder; and the ceiling on
 * research (`maxResearch`, within `maxNewPages`) has room. A ceiling is never a target.
 */
export function checkProtocol(p, {
  questionIds = [],
  articlesRoute = null,
  sitePages = null,
  samples = [],
  maxLimits,
  maxSteps,
  maxReads = Infinity,
  appFiles = null,
  researchInWindow = 0,
  maxResearch = Infinity,
  pagesInWindow = 0,
  maxNewPages = Infinity,
  windowWeeks = 1,
  held = [],
  others = [],
} = {}) {
  const errors = [];
  if (!RESEARCH_KINDS.includes(p.kind)) errors.push(`the kind "${p.kind ?? ''}" is none of ${RESEARCH_KINDS.join(', ')}`);
  if (!oneLine(p.title)) errors.push('the protocol has no title: the question the piece answers, in the buyers\' words');
  if (!p.questionId) errors.push('a research piece answers a buyer question of the set (questionId)');
  else if (!questionIds.includes(p.questionId)) errors.push(`${p.questionId} is not a question of the set`);
  if (!p.route || !ROUTE.test(p.route)) errors.push(`the route "${p.route ?? ''}" is not a path such as /blog/rush-job-walkthrough`);
  else if (!articlesRoute) errors.push('the site has no articles folder set (articlesRoute): setup settles it');
  else if (!directlyIn(p.route, articlesRoute)) errors.push(`the route ${p.route} is not directly in the articles folder (${articlesRoute}/<slug>, one level)`);
  if (sitePages && p.route && sitePages.map((r) => r.replace(/\/+$/, '') || '/').includes(p.route.replace(/\/+$/, ''))) errors.push(`${p.route} is a page the site has already`);
  for (const o of others) if (o.route === p.route && o.slug !== p.slug) errors.push(`the protocol ${o.slug} has the route ${p.route} already`);
  if (!oneLine(p.evidence)) errors.push('"Why it is worth it" is empty: the evidence that buyers ask this, in one line');
  if (!p.ranksNow?.length) errors.push('"What answers it now" is empty: read the pages that answer the question now, and say what each lacks');
  for (const r of p.ranksNow || []) {
    const at = `"What answers it now": ${r.url ?? 'a page'}`;
    if (!/^https?:\/\//.test(r.url || '')) errors.push(`${at} has no address`);
    if (!DATE.test(r.read || '')) errors.push(`${at} has no date it was read`);
    if (!oneLine(r.lacks)) errors.push(`${at} does not say what it lacks`);
  }
  if (!oneLine(p.firstHand)) errors.push('"What only a run can show" is empty: without first-hand material the run gives, it is no research piece');
  if (!String(p.method ?? '').trim()) errors.push('the method is empty: say how the run answers the question, before it runs');

  // The sample: the owner's own, one made for the piece, or a third party's shown with their permission.
  if (p.sample) {
    if (!SAMPLE_KINDS.includes(p.sample.kind)) errors.push(`the sample's kind "${p.sample.kind ?? ''}" is none of ${SAMPLE_KINDS.join(', ')}`);
    if (!oneLine(p.sample.what)) errors.push('the sample says not what it is');
    if (p.sample.kind === 'permission' && !oneLine(p.sample.permission)) errors.push("a third party's sample is shown only with their permission: say who gave it, and when");
  }

  // The steps.
  const steps = p.steps || [];
  if (!steps.length) errors.push('the protocol has no steps');
  if (steps.length > maxSteps) errors.push(`${steps.length} steps, more than a protocol takes (${maxSteps})`);
  const reads = steps.filter((s) => stepKind(s) === 'read');
  if (reads.length > maxReads) errors.push(`${reads.length} pages read, more than a protocol reads (${maxReads})`);
  const ids = new Set();
  const variants = new Set((p.variants || []).map((v) => v.id));
  const sampleNames = new Set(samples.map((s) => s.name));
  const shots = new Set();
  for (const [i, s] of steps.entries()) {
    const label = `step ${s.id ?? i + 1}`;
    if (!ID.test(s.id || '')) errors.push(`${label}: its id is small letters, digits and dashes (s1, before, ask-claude)`);
    if (ids.has(s.id)) errors.push(`${label}: the id is used twice`);
    ids.add(s.id);
    if (!oneLine(s.does)) errors.push(`${label}: say what it does for the reader`);
    const k = stepKind(s);
    if (!k) errors.push(`${label}: a step holds exactly one of command, sample, ask and shoot`);
    if (k === 'command' && !oneLine(s.command)) errors.push(`${label}: the command is empty`);
    if (k === 'sample') {
      if (!sampleNames.has(s.sample)) errors.push(`${label}: the settings have no sample command "${s.sample}" (samples)${sampleNames.size ? `; they have ${[...sampleNames].join(', ')}` : ''}`);
      if (!p.sample) errors.push(`${label}: it runs the product on a sample, and the protocol says not what the sample is`);
    }
    if (k === 'ask') {
      if (!ASSISTANTS[s.ask]) errors.push(`${label}: "${s.ask}" is none of the assistants (${Object.keys(ASSISTANTS).join(', ')})`);
      if (!String(s.prompt ?? '').trim()) errors.push(`${label}: the prompt is empty`);
      if (s.save !== undefined && !FILE_NAME.test(s.save || '')) errors.push(`${label}: save names a file such as index.html`);
    }
    if (k === 'read') {
      if (!/^https?:\/\//.test(s.read.url || '')) errors.push(`${label}: read names a public page's address, with its scheme`);
      if (s.read.find !== undefined && (!Array.isArray(s.read.find) || s.read.find.some((f) => !oneLine(f)))) errors.push(`${label}: find is a list of words to look for on the page`);
      if (s.read.record !== undefined && !RECORD_KINDS.includes(s.read.record)) errors.push(`${label}: the record "${s.read.record}" is none of ${RECORD_KINDS.join(', ')}`);
      if (p.kind === 'analysis' && !s.read.record) errors.push(`${label}: an analysis reads public records alone: say which kind this one is (${RECORD_KINDS.join(', ')})`);
    }
    if (k === 'shoot') {
      const sh = s.shoot;
      if (!SHOT_NAME.test(sh.name || '')) errors.push(`${label}: the screenshot's name is like before.png (small letters, digits and dashes)`);
      if (shots.has(sh.name)) errors.push(`${label}: the screenshot ${sh.name} is named twice`);
      shots.add(sh.name);
      const from = ['step', 'path', 'url'].filter((x) => sh[x]);
      if (from.length !== 1) errors.push(`${label}: a screenshot is of one of: a step's file (step), a path of the app (path), an address (url)`);
      if (sh.step && !ids.has(sh.step)) errors.push(`${label}: it shows step ${sh.step}, which is no step before it`);
      if (sh.file !== undefined && !/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(sh.file || '')) errors.push(`${label}: file names a file of that step's output, such as index.html`);
      if (sh.path && !/^\/\S*$/.test(sh.path)) errors.push(`${label}: path is a path of the app such as /invoices/new`);
      if (sh.url && !/^https?:\/\//.test(sh.url)) errors.push(`${label}: url is an address with its scheme`);
      if (sh.url && !p.sample) errors.push(`${label}: a screenshot of an address shows someone's site: say in the sample whose it is`);
      for (const st of (sh.steps || []).map((x) => (typeof x === 'string' ? parseStep(x) : x))) if ('unknown' in st) errors.push(`${label}: a step is click <selector>, type <selector> = <text>, wait <milliseconds> or wait for <selector>`);
    }
    if (s.variant !== undefined && !variants.has(s.variant)) errors.push(`${label}: the variant "${s.variant}" is none of the protocol's`);
  }

  // What each kind asks of its steps. A read is no run: it gathers what a page says.
  const running = steps.filter((s) => ['command', 'sample', 'ask'].includes(stepKind(s)));
  const gathering = steps.filter((s) => ['command', 'sample', 'ask', 'read'].includes(stepKind(s)));
  if (p.kind === 'tutorial' && running.length < 2) errors.push('a tutorial runs two steps at least: a task done in one step is a paragraph, not a tutorial');
  if (p.kind === 'case') {
    if (!steps.some((s) => stepKind(s) === 'sample')) errors.push('a case study runs the product on its sample (a sample step)');
    if (shots.size < 2) errors.push('a case study shows the sample before and after: two screenshots at least');
    if (!p.sample) errors.push('a case study says what its sample is');
  }
  if (p.kind === 'study') {
    if ((p.variants || []).length < 2) errors.push('a study compares two variants at least, each named before the run');
    for (const v of p.variants || []) {
      if (!ID.test(v.id || '')) errors.push(`the variant "${v.id ?? ''}": its id is small letters, digits and dashes`);
      if (!oneLine(v.label)) errors.push(`the variant ${v.id}: say what it is`);
      if (!gathering.some((s) => s.variant === v.id)) errors.push(`the variant ${v.id} has no step that runs or reads it`);
    }
    for (const s of gathering) if (!s.variant) errors.push(`step ${s.id}: in a study every step that runs or reads something belongs to a variant`);
    if (!p.measures?.length) errors.push('a study names what it measures before it runs ("What is measured")');
  }
  if (p.kind === 'analysis') {
    if (reads.length < 2) errors.push('an analysis of real cases reads two public records at least');
    const other = steps.filter((s) => !['read', 'shoot'].includes(stepKind(s)));
    for (const s of other) errors.push(`step ${s.id}: an analysis reads public records and runs nothing`);
    if (!p.subjects?.length) errors.push('an analysis names the organisations its cases are about (subjects), each as its records name it');
    for (const x of p.subjects || []) {
      if (!oneLine(x.name)) errors.push('a subject has no name');
      if (!x.step || !reads.some((r) => r.id === x.step)) errors.push(`the subject ${x.name ?? '?'}: name the read step of the record that names it (step)`);
    }
    if (!oneLine(p.people)) errors.push('an analysis says how it treats the people in its cases (people): it names no one a record does not name, and never a whistleblower, a victim or a witness who has not made themselves public');
    if (p.sample) errors.push('an analysis has no sample: its cases are public records');
  }

  // Limits: the protocol's own, never past the plugin's.
  const lim = p.limits || {};
  for (const [k, what] of [['steps', 'steps'], ['minutes', 'minutes a step'], ['usd', 'dollars of model calls']]) {
    if (lim[k] === undefined) continue;
    if (!(typeof lim[k] === 'number' && lim[k] > 0)) errors.push(`limits.${k} is a number above 0`);
    else if (lim[k] > maxLimits[k]) errors.push(`limits.${k}: ${lim[k]} ${what}, past the plugin's limit (${maxLimits[k]})`);
  }
  const limited = limitsOf(p, maxLimits);
  if (running.length > limited.steps) errors.push(`${running.length} steps run, past the protocol's limit of ${limited.steps}`);
  if (steps.some((s) => ['command', 'sample'].includes(stepKind(s))) && !oneLine(lim.estimate)) errors.push("limits.estimate: the owner's commands spend on the owner's accounts, which the plugin cannot count: say what a run of them may cost");

  for (const f of p.dependsOn || []) if (appFiles && !appFiles.includes(f)) errors.push(`dependsOn: ${f} is not a file of the app`);
  if (p.dependsOn?.length && p.kind !== 'tutorial') errors.push('dependsOn is for a tutorial: the files of the app its steps depend on');

  for (const h of held) errors.push(`${h.route} has moved nothing: ${h.why} Rework or retire it before the site takes another new page`);
  if (researchInWindow >= maxResearch) errors.push(`${researchInWindow} research piece(s) were begun in the last ${windowWeeks} week(s), the ceiling (${maxResearch}); the ceiling is the most, never a target`);
  if (pagesInWindow >= maxNewPages) errors.push(`${pagesInWindow} new page(s) were briefed in the last ${windowWeeks} week(s), the ceiling (${maxNewPages})`);
  return errors;
}

/**
 * A research piece's brief against its protocol and the attempt it rests on (part 7),
 * one line each: empty when it may be written. The protocol stands approved and the
 * attempt ran it as it stands; the brief answers the protocol's question at its route;
 * every claim rests on a step of that attempt; the screenshots it shows were taken in
 * it; and what each kind owes its reader is there: a tutorial shows only steps that
 * worked, all of them; a case study its sample run and two screenshots, before and
 * after; a study every variant's result, the poor ones included; an analysis each
 * subject's record, and nothing but records.
 */
export function researchProblems(b, { protocol, attempt }) {
  const r = b.research;
  const errors = [];
  if (!r) return errors;
  if (!protocol) return [`there is no protocol ${r.protocol ?? '(none named)'}`];
  if (!isApproved(protocol)) errors.push(`the protocol ${r.protocol} does not stand approved: the owner says yes to it before it runs, and again after any change`);
  if (!attempt) return [...errors, `the protocol ${r.protocol} has no attempt ${r.attempt ?? '(none named)'}: run it first`];
  if (attempt.fingerprint !== fingerprint(protocol)) errors.push(`attempt ${attempt.attempt} ran another version of the protocol: run it again as it stands`);
  if (b.route !== protocol.route) errors.push(`the brief's route ${b.route} is not the protocol's (${protocol.route})`);
  if (b.questionId !== protocol.questionId) errors.push(`the brief answers ${b.questionId ?? 'no question'}, and the protocol ${protocol.questionId}`);
  const steps = new Map(attempt.steps.map((s) => [s.id, s]));
  const claims = r.claims || [];
  const on = (id) => claims.filter((c) => c.run?.step === id);
  for (const c of claims) if (c.run && steps.get(c.run.step)?.skipped) errors.push(`"${c.text.slice(0, 50)}" rests on step ${c.run.step}, which did not run`);
  const shots = new Map(attempt.steps.filter((s) => s.kind === 'shoot').map((s) => [s.name, s]));
  for (const name of r.screenshots || []) {
    const s = shots.get(name);
    if (!s) errors.push(`the screenshot ${name} is none the attempt took`);
    else if (!s.ok) errors.push(`the screenshot ${name} was not taken: ${s.why ?? 'it failed'}`);
  }
  if (protocol.sample?.kind === 'made' && !oneLine(r.sampleLine)) errors.push('the sample was made for the piece: the page says so (research.sampleLine)');
  if (protocol.sample?.kind === 'permission' && !oneLine(r.sampleLine)) errors.push("the sample is a third party's, shown with permission: the page says whose it is (research.sampleLine)");
  if (protocol.kind === 'tutorial') {
    for (const s of attempt.steps) if (!s.ok) errors.push(`step ${s.id} did not work (${s.why ?? 'failed'}): a tutorial shows only steps that worked, so fix it and run again`);
    for (const s of protocol.steps) if (['command', 'sample', 'ask'].includes(stepKind(s)) && !on(s.id).length) errors.push(`the tutorial leaves out step ${s.id}: every step it ran is shown`);
  }
  if (protocol.kind === 'case') {
    for (const s of protocol.steps.filter((x) => stepKind(x) === 'sample')) if (!steps.get(s.id)?.ok) errors.push(`the sample step ${s.id} did not work: a case study shows the product's real result`);
    if ((r.screenshots || []).filter((n) => shots.get(n)?.ok).length < 2) errors.push('a case study shows two screenshots at least, before and after');
  }
  if (protocol.kind === 'study') {
    for (const v of protocol.variants || []) {
      const ids = protocol.steps.filter((s) => s.variant === v.id).map((s) => s.id);
      if (!ids.some((id) => on(id).length)) errors.push(`the variant ${v.id} has no result on the page: a study reports every variant it named, the poor ones and the failed ones included`);
    }
  }
  if (protocol.kind === 'analysis') {
    for (const c of claims) if (c.run && steps.get(c.run.step) && steps.get(c.run.step).kind !== 'read') errors.push(`"${c.text.slice(0, 50)}" rests on step ${c.run.step}, which is no record`);
    for (const x of protocol.subjects || []) {
      if (!steps.get(x.step)?.ok) errors.push(`the record that names ${x.name} (step ${x.step}) was not read: ${steps.get(x.step)?.why ?? 'not run'}`);
      else if (!on(x.step).length) errors.push(`no claim rests on the record that names ${x.name} (step ${x.step})`);
    }
    for (const c of claims) if (c.run && steps.get(c.run.step) && !steps.get(c.run.step).ok) errors.push(`"${c.text.slice(0, 50)}" rests on step ${c.run.step}, whose record was not read`);
  }
  return errors;
}
