/**
 * The blind native reader's pure half (`discovery-harness native-check`): a text cut into
 * the lines a reader judges, the brief a reader gets, the call to the Claude Code CLI,
 * its verdict read and the runs of one line folded into one verdict; and the native
 * examples file (`nativeExamplesPath/<language>.md`): its form, its rules and the native
 * sentences the reader is calibrated on.
 *
 * Why a blind reader. The writer of a draft passes its own carried-over phrasing, and a
 * turn a language model reaches for, as readily as it wrote them: it reads with the ear
 * that made them. So each line goes to a fresh model call that sees only a brief, the
 * line and the passage around it: no tools, no settings, no project, nothing of the run
 * or the writer, never a rival wording. A line its first run flags is read again until it
 * has its runs, and a majority decides. The patterns the reader listens for are the
 * reader's alone: no writer is handed them, which writes the opposite caricature.
 *
 * A second reader listens to whole paragraphs, the same blind way: does the paragraph's
 * rhythm run flat, its sentences of one length and one build, one after another? It
 * flags such a paragraph for a rewrite; nothing here varies a text by itself, since
 * variation added for its own sake is what makes a text read as made.
 */
import { createHash } from 'node:crypto';

/** The kinds of text the reader is told it is reading, and what each is. */
export const TEXT_KINDS = {
  page: { what: (p) => `an article on ${p}'s own website, for the people who might buy it`, writer: "articles for a software company's website" },
  mention: { what: (p) => `a reply, a listing or a note the maker of ${p} writes on another site, under their own name`, writer: 'posts and replies on forums, directories and blogs' },
  post: { what: (p) => `a post on ${p}'s own social profile`, writer: "posts for a software company's social profiles" },
  changelog: { what: (p) => `an entry of ${p}'s changelog: what changed in a release, for the people who use it`, writer: 'release notes for software products' },
  question: { what: (p) => `questions a buyer of a product like ${p} types to an AI assistant or a search box, in their own words`, writer: 'what people type into search boxes and AI assistants' },
};

/** Abbreviations a sentence does not end at, in the languages the plugin meets most; lowercase, without their last dot. */
const ABBREVIATIONS = new Set([
  'e.g', 'i.e', 'etc', 'vs', 'cf', 'approx', 'no', 'mr', 'mrs', 'ms', 'dr', 'prof', 'inc', 'ltd', 'co', 'st', 'jr', 'sr',
  'např', 'tj', 'tzv', 'atd', 'apod', 'resp', 'mj', 'popř', 'př', 'č', 'odst', 'písm', 'sb', 'zák', 'kč', 'ing', 'mgr', 'judr', 'mudr', 'phdr', 's.r.o', 'a.s', 'spol',
  'napr', 'tzn', 'ods',
  'z.b', 'bzw', 'usw', 'ca', 'abs', 'nr', 'gmbh', 'd.h', 'u.a',
  'np', 'itd', 'itp', 'tzw', 'ul', 'zł',
  'p.ex', 'env', 'mme', 'mlle', 'ex',
]);

/** The English name of a language from its ISO 639-1 code (`cs` → Czech). */
export function languageName(code) {
  try {
    const name = new Intl.DisplayNames(['en'], { type: 'language' }).of(code);
    return name && name !== code ? name : code;
  } catch {
    return code;
  }
}

/** The language a line written by a model may carry constructions over from: English, unless the text is in English. */
export function sourceLanguage(code) {
  return code === 'en' ? 'another language' : 'English';
}

/** A line of Markdown as a reader sees it: links as their words, no emphasis, no code marks, no citation brackets. */
export function plainLine(text) {
  return text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[(source|fact):[^\]]*\]/gi, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<https?:[^>]+>/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/(^|[\s(])\*(\S(?:.*?\S)?)\*(?=[\s).,;:!?]|$)/g, '$1$2')
    .replace(/\s+/g, ' ')
    .trim();
}

/** A paragraph cut into sentences: at a stop followed by a space and a capital, a digit or an opening quote, never after an abbreviation, an initial or a day's ordinal. */
export function splitSentences(text) {
  const out = [];
  const re = /([.!?…]+)(["'»“”’)\]]*)\s+(?=[\p{Lu}\p{N}"'„«“‘(¿¡])/gu;
  let start = 0;
  let m;
  while ((m = re.exec(text))) {
    const before = text.slice(start, m.index);
    const last = (/(\S+)$/.exec(before)?.[1] ?? '').replace(/^[("'„«“‘]+/, '');
    const lower = last.toLowerCase();
    const stop = m[1];
    if (stop === '.' && (ABBREVIATIONS.has(lower) || /^\p{L}$/u.test(last) || /^\d{1,2}$/.test(last) || /^(\p{L}\.)+\p{L}$/u.test(last))) continue;
    const end = m.index + m[1].length + m[2].length;
    out.push(text.slice(start, end).trim());
    start = end;
  }
  const rest = text.slice(start).trim();
  if (rest) out.push(rest);
  return out.filter((s) => /\p{L}/u.test(s));
}

/**
 * The blocks of a Markdown text: headings, paragraphs, list items and quoted lines, in
 * order, each its plain words. Front matter, code, tables (but for a question set's),
 * images, rules and comments are left out: they are not prose a reader reads.
 */
export function textBlocks(markdown, { questions = false } = {}) {
  let text = String(markdown ?? '').replace(/\r\n?/g, '\n');
  if (text.startsWith('---\n')) {
    const end = text.indexOf('\n---', 4);
    if (end > 0) text = text.slice(end + 4);
  }
  text = text.replace(/<!--[\s\S]*?-->/g, '');
  const blocks = [];
  let para = [];
  let fence = false;
  const flush = () => {
    const t = plainLine(para.join(' '));
    if (t) blocks.push({ kind: 'paragraph', text: t });
    para = [];
  };
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (/^(```|~~~)/.test(line)) {
      flush();
      fence = !fence;
      continue;
    }
    if (fence) continue;
    if (!line || /^([-*_])\1{2,}$/.test(line)) {
      flush();
      continue;
    }
    if (line.startsWith('|')) {
      flush();
      if (questions) {
        const cells = line.split('|').slice(1, -1).map((c) => c.trim());
        const last = cells.at(-1) ?? '';
        if (!/^:?-{3,}:?$/.test(last) && /\?\s*$/.test(last)) blocks.push({ kind: 'row', text: plainLine(last) });
      }
      continue;
    }
    const h = /^#{1,6}\s+(.+?)\s*#*$/.exec(line);
    if (h) {
      flush();
      const t = plainLine(h[1]);
      if (t) blocks.push({ kind: 'heading', text: t });
      continue;
    }
    const item = /^(?:[-*+]|\d{1,3}[.)])\s+(.*)$/.exec(line);
    if (item) {
      flush();
      const t = plainLine(item[1]);
      if (t) blocks.push({ kind: 'item', text: t });
      continue;
    }
    if (/^!\[[^\]]*\]\([^)]*\)$/.test(line)) {
      flush();
      continue;
    }
    para.push(line.replace(/^>\s?/, ''));
    if (questions) flush();
  }
  flush();
  return blocks;
}

/**
 * The lines a reader judges, numbered from 1: a heading whole (its context the
 * paragraph under it), a paragraph or list item sentence by sentence (its context the
 * block, with the heading above it). Under `question` every block is one line: a
 * question set's table rows where the text has them, else every line but its headings.
 */
export function readerLines(markdown, kind) {
  const questions = kind === 'question';
  let blocks = textBlocks(markdown, { questions });
  if (questions) blocks = blocks.some((b) => b.kind === 'row') ? blocks.filter((b) => b.kind === 'row') : blocks.filter((b) => b.kind !== 'heading');
  const lines = [];
  let heading = null;
  blocks.forEach((b, i) => {
    if (b.kind === 'heading' && !questions) {
      heading = b.text;
      const next = blocks[i + 1];
      lines.push({ n: lines.length + 1, heading: true, text: b.text, context: next && next.kind !== 'heading' ? `${b.text}\n\n${next.text}` : b.text });
      return;
    }
    const context = heading ? `${heading}\n\n${b.text}` : b.text;
    const sentences = questions ? [b.text] : splitSentences(b.text);
    for (const s of sentences) lines.push({ n: lines.length + 1, heading: false, text: s, context });
  });
  return lines;
}

/**
 * The brief a reader gets as its whole system prompt: who it is (a native writer of this
 * kind of text), what the text is and who reads it, then the two questions that decide
 * and what else it returns. It names no rival wording, so a line is never judged by
 * comparison, and it is never shown to a writer.
 */
export function readerBrief({ lang, kind, product, paragraph, readers, market }) {
  const L = languageName(lang);
  const source = sourceLanguage(lang);
  const k = TEXT_KINDS[kind];
  const what = k.what(product || 'the product');
  const a = /^[AEIOU]/.test(L) ? 'an' : 'a';
  const lines = [
    `You are a native ${L} writer and editor. For years you have written ${k.writer} in ${L}, and you read with a native ear: you hear at once a sentence that is correct but that nobody writing in ${L} from the start would put that way.`,
    '',
    `The text is ${what}.${paragraph ? ` What the product is: ${paragraph}` : ''}`,
  ];
  if (readers) lines.push(`Who reads it: ${readers}`);
  if (kind === 'question') lines.push(`Each line is one question, as a buyer${market ? ` in ${market}` : ''} would type it. Typed questions are short and plain, and may drop words a written sentence keeps: that is how people type, not a fault.`);
  lines.push(
    '',
    'You get ONE line of the text, and the passage it stands in. Judge only that line, on its own, as a native writer of this text for this reader would. The passage is there so you know what the line refers to: do not judge it, and do not compare the line with anything. Whether it is true is not your concern; keep its meaning.',
    `A line marked as a heading is a heading: short and without a verb is normal for one. The product's name${product ? `, ${product},` : ''} and words in quotation marks that name what a reader sees on a screen stay as they are and are not judged.`,
    '',
    'Two questions decide. Answer each on its own, and "yes" only where you can quote the words that give it away:',
    `- "carried_over": "yes" when the line reads as carried over from ${source}: a construction, idiom, word order, word or turn of phrase of that language in ${L} words, which native ${L} writing does not use; "no" when it reads as written in ${L} from the start, even if you would polish it. Stiff, official, impersonal or plain sentences are written by natives too: that is register, for "problems" and "rewrite", never "yes". A word ${L} shares with ${source} is no evidence where native writers use it.`,
    '- "carried_over_words": when "yes", the exact words and the pattern of the other language behind them; otherwise "".',
    `- "generated": "yes" when ${a} ${L} reader would sense that a language model wrote the line rather than a person: a turn such writing leans on that native writers of this text rarely use, where it does no work. Such as a contrast with a claim nobody made, three things kept for their rhythm, an aside between dashes where a native writer would use a comma or a new sentence, a stock word of generated copy or its ${L} counterpart, a question the next words answer, cheer where a person would just say what happened. Three things the reader needs are a list, and a contrast with what readers really believe is an argument. Plain or dull writing is not "yes": people write that too.`,
    '- "generated_words": when "yes", the exact words and the pattern; otherwise "".',
    `- "rewrite": the line as a native ${L} writer of this text would write it, in ${L}; the line unchanged where you would write it so. No shorter, no new claim, no pattern traded for another, never more colourful than a native writer would be.`,
    '- "difference": "none" (unchanged), "minor" (punctuation, or one word for a near-synonym) or "material" (a construction, word order or wording a reader would notice).',
    '- "problems": the words that are off, each with why, in English; [] where none are.',
    '- "back_translation": a close, literal English translation of the ORIGINAL line, keeping its structure; "rewrite_back_translation": the same for your rewrite.',
    'Reply with JSON only.',
  );
  return lines.join('\n');
}

/** The form the reader's reply is held to (the CLI's `--json-schema`). */
export const VERDICT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['carried_over', 'carried_over_words', 'generated', 'generated_words', 'rewrite', 'difference', 'problems', 'back_translation', 'rewrite_back_translation'],
  properties: {
    carried_over: { type: 'string', enum: ['yes', 'no'] },
    carried_over_words: { type: 'string' },
    generated: { type: 'string', enum: ['yes', 'no'] },
    generated_words: { type: 'string' },
    rewrite: { type: 'string' },
    difference: { type: 'string', enum: ['none', 'minor', 'material'] },
    problems: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, required: ['words', 'why'], properties: { words: { type: 'string' }, why: { type: 'string' } } },
    },
    back_translation: { type: 'string' },
    rewrite_back_translation: { type: 'string' },
  },
};

/**
 * One line's call to the Claude Code CLI: the brief as the whole system prompt, no
 * tools, no settings (so no hooks, CLAUDE.md or memory), none of the account's MCP
 * servers, no saved session, and the reply held to VERDICT_SCHEMA. The passage, marked
 * as context, and the line go on stdin. The caller starts it outside the repository.
 */
export function readerCall({ model, brief, line }) {
  return {
    args: [
      '-p',
      '--model', model,
      '--system-prompt', brief,
      '--tools', '',
      '--setting-sources', '',
      '--strict-mcp-config',
      '--no-session-persistence',
      '--json-schema', JSON.stringify(VERDICT_SCHEMA),
      '--output-format', 'json',
    ],
    input: `The passage (context, not judged):\n${line.context}\n\nThe ${line.heading ? 'heading' : 'line'} to judge:\n${line.text}`,
  };
}

const words = (s) => String(s ?? '').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** The reader's verdict from the CLI's JSON result: its structured output, or its result text read as JSON. Throws on anything else. */
export function verdictOf(data, line) {
  if (!data || data.is_error) throw new Error(`the CLI answered with an error (${String(data?.result || data?.subtype || 'no result').slice(0, 200)})`);
  let v = data.structured_output;
  if (!v || typeof v !== 'object') {
    const t = String(data.result ?? '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    v = JSON.parse(t);
  }
  for (const key of ['carried_over', 'generated', 'rewrite', 'difference', 'back_translation']) {
    if (typeof v[key] !== 'string') throw new Error(`the reply has no ${key}`);
  }
  const same = words(v.rewrite).join(' ') === words(line.text).join(' ');
  return {
    carriedOver: v.carried_over === 'yes',
    carriedOverWords: v.carried_over_words ?? '',
    generated: v.generated === 'yes',
    generatedWords: v.generated_words ?? '',
    rewrite: v.rewrite,
    difference: same ? 'none' : ['none', 'minor', 'material'].includes(v.difference) ? v.difference : 'material',
    problems: Array.isArray(v.problems) ? v.problems.filter((p) => p && typeof p.words === 'string') : [],
    backTranslation: v.back_translation,
    rewriteBackTranslation: v.rewrite_back_translation ?? '',
  };
}

/** Whether a line's first run earns it the rest of its runs: it found the line carried over or generated, would change it materially, or did not answer. */
export function needsMoreRuns(first) {
  if (!first?.verdict) return true;
  const v = first.verdict;
  return v.carriedOver || v.generated || v.difference === 'material';
}

/**
 * A line's runs folded into one verdict: `fail` where most runs that answered found it
 * carried over, or most found it generated (each question counted on its own); `edit`
 * where it does not fail and most would change it materially; `pass` otherwise; `error`
 * where no run answered. Every distinct rewrite is kept with how many runs wrote it.
 */
export function foldRuns(line, runs) {
  const base = { n: line.n, heading: line.heading, text: line.text, context: line.context };
  const answered = runs.filter((r) => r.verdict).map((r) => r.verdict);
  if (!answered.length) return { ...base, verdict: 'error', error: runs.find((r) => r.error)?.error ?? 'no run answered' };
  const most = (xs) => xs.length * 2 > answered.length;
  const carried = answered.filter((v) => v.carriedOver);
  const generated = answered.filter((v) => v.generated);
  const material = answered.filter((v) => v.difference === 'material');
  const fails = most(carried) || most(generated);
  const verdict = fails ? 'fail' : most(material) ? 'edit' : 'pass';
  const counts = new Map();
  for (const v of answered) {
    if (v.difference === 'none') continue;
    const c = counts.get(v.rewrite) ?? { text: v.rewrite, count: 0, backTranslation: v.rewriteBackTranslation };
    c.count++;
    counts.set(v.rewrite, c);
  }
  const seen = new Set();
  const problems = [];
  for (const v of answered) {
    for (const p of v.problems) {
      if (seen.has(p.words)) continue;
      seen.add(p.words);
      problems.push({ words: p.words, why: p.why ?? '' });
    }
  }
  return {
    ...base,
    verdict,
    runs: answered.length,
    carriedOverRuns: carried.length,
    generatedRuns: generated.length,
    carriedOver: [...new Set(carried.map((v) => v.carriedOverWords).filter(Boolean))],
    generatedWords: [...new Set(generated.map((v) => v.generatedWords).filter(Boolean))],
    backTranslation: answered[0].backTranslation,
    problems: verdict === 'pass' ? [] : problems,
    rewrites: verdict === 'pass' ? [] : [...counts.values()].sort((a, b) => b.count - a.count),
  };
}

// ── The rhythm of a paragraph ──────────────────────────────────────────────────

/**
 * The paragraphs whose rhythm a reader judges, numbered from 1: every paragraph of
 * `minSentences` sentences or more (fewer have no rhythm to speak of), with the heading
 * above it as its context and the numbers of the lines (`readerLines`) it holds. List
 * items, headings and a question set are not read for rhythm: a list is parallel by
 * design.
 */
export function rhythmParagraphs(markdown, kind, minSentences) {
  if (kind === 'question') return [];
  const out = [];
  let n = 0;
  let heading = null;
  for (const b of textBlocks(markdown)) {
    if (b.kind === 'heading') {
      heading = b.text;
      n++;
      continue;
    }
    const sentences = splitSentences(b.text);
    const first = n + 1;
    n += sentences.length;
    if (b.kind !== 'paragraph' || sentences.length < minSentences) continue;
    out.push({ p: out.length + 1, lines: [first, n], sentences: sentences.length, text: b.text, heading });
  }
  return out;
}

/**
 * The rhythm reader's whole system prompt: a native writer of this kind of text, the
 * text and its readers, then the one question that decides and what else it returns.
 * Like the line reader's brief it is never shown to a writer.
 */
export function rhythmBrief({ lang, kind, product, paragraph, readers }) {
  const L = languageName(lang);
  const k = TEXT_KINDS[kind];
  const lines = [
    `You are a native ${L} writer and editor. For years you have written ${k.writer} in ${L}, and you read with a native ear: you hear at once when a paragraph's rhythm has gone flat.`,
    '',
    `The text is ${k.what(product || 'the product')}.${paragraph ? ` What the product is: ${paragraph}` : ''}`,
  ];
  if (readers) lines.push(`Who reads it: ${readers}`);
  lines.push(
    '',
    'You get ONE paragraph of the text, and the heading it stands under. Judge only how the paragraph moves from sentence to sentence: not its words one by one, not whether it is true, not whether you agree with it. The heading is there so you know what the paragraph is about: do not judge it.',
    '',
    'One question decides. Answer "yes" only where you can point to the sentences that give it away:',
    `- "flat": "yes" when the paragraph's rhythm is flat or monotonous: its sentences run at much the same length and on the same build, one after another (the same opening, the same order of parts, the same weight), so that it reads as a list set out in sentences, and a native ${L} writer would join, split or reorder them. "no" when the length and build of the sentences follow what each one says, even where they are plain, short or alike in places. Short sentences that each take one step, or a parallel that carries the argument, are not flat. Plain or dull writing is not "yes" on its own: judge the rhythm alone.`,
    '- "flat_words": when "yes", which sentences make it flat and how (their lengths, the build they share); otherwise "".',
    `- "rewrite": when "yes", the paragraph as a native ${L} writer of this text would write it, in ${L}: the same claims, nothing added and nothing left out, each sentence as long as what it says needs. No fragment for effect, no question the next words answer, no aside between dashes, no sentence varied only to vary it, never more colourful than a native writer would be. When "no", the paragraph unchanged.`,
    '- "back_translation": a close, literal English translation of the ORIGINAL paragraph, keeping its sentences as they are; "rewrite_back_translation": the same for your rewrite.',
    'Reply with JSON only.',
  );
  return lines.join('\n');
}

/** The form the rhythm reader's reply is held to. */
export const RHYTHM_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['flat', 'flat_words', 'rewrite', 'back_translation', 'rewrite_back_translation'],
  properties: {
    flat: { type: 'string', enum: ['yes', 'no'] },
    flat_words: { type: 'string' },
    rewrite: { type: 'string' },
    back_translation: { type: 'string' },
    rewrite_back_translation: { type: 'string' },
  },
};

/** One paragraph's call: as blind as a line's (`readerCall`), the heading marked as context. */
export function rhythmCall({ model, brief, paragraph }) {
  const { args } = readerCall({ model, brief, line: { text: '', context: '' } });
  args[args.indexOf('--json-schema') + 1] = JSON.stringify(RHYTHM_SCHEMA);
  return {
    args,
    input: `${paragraph.heading ? `The heading it stands under (context, not judged):\n${paragraph.heading}\n\n` : ''}The paragraph to judge:\n${paragraph.text}`,
  };
}

/** The rhythm reader's verdict from the CLI's JSON result. Throws on anything else. */
export function rhythmVerdictOf(data, paragraph) {
  if (!data || data.is_error) throw new Error(`the CLI answered with an error (${String(data?.result || data?.subtype || 'no result').slice(0, 200)})`);
  let v = data.structured_output;
  if (!v || typeof v !== 'object') {
    const t = String(data.result ?? '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    v = JSON.parse(t);
  }
  for (const key of ['flat', 'rewrite', 'back_translation']) {
    if (typeof v[key] !== 'string') throw new Error(`the reply has no ${key}`);
  }
  // Punctuation counts here: a rewrite may join two sentences and keep every word.
  const same = v.rewrite.replace(/\s+/g, ' ').trim() === paragraph.text.replace(/\s+/g, ' ').trim();
  return { flat: v.flat === 'yes', flatWords: v.flat_words ?? '', rewrite: same ? null : v.rewrite, backTranslation: v.back_translation, rewriteBackTranslation: v.rewrite_back_translation ?? '' };
}

/** Whether a paragraph's first run earns it the rest of its runs: it found the rhythm flat, or did not answer. */
export const needsMoreRhythmRuns = (first) => !first?.verdict || first.verdict.flat;

/** A paragraph's runs folded into one verdict: `flat` where most runs that answered found it flat, `pass` otherwise, `error` where no run answered. */
export function foldRhythm(paragraph, runs) {
  const base = { p: paragraph.p, lines: paragraph.lines, text: paragraph.text, heading: paragraph.heading };
  const answered = runs.filter((r) => r.verdict).map((r) => r.verdict);
  if (!answered.length) return { ...base, verdict: 'error', error: runs.find((r) => r.error)?.error ?? 'no run answered' };
  const flat = answered.filter((v) => v.flat);
  const verdict = flat.length * 2 > answered.length ? 'flat' : 'pass';
  const counts = new Map();
  for (const v of flat) {
    if (!v.rewrite) continue;
    const c = counts.get(v.rewrite) ?? { text: v.rewrite, count: 0, backTranslation: v.rewriteBackTranslation };
    c.count++;
    counts.set(v.rewrite, c);
  }
  return {
    ...base,
    verdict,
    runs: answered.length,
    flatRuns: flat.length,
    flatWords: verdict === 'flat' ? [...new Set(flat.map((v) => v.flatWords).filter(Boolean))] : [],
    backTranslation: answered[0].backTranslation,
    rewrites: verdict === 'flat' ? [...counts.values()].sort((a, b) => b.count - a.count) : [],
  };
}

/** The key a paragraph's verdict is kept under: its words, its heading, the language and the kind. */
export const rhythmKey = (paragraph, lang, kind) => createHash('sha256').update(JSON.stringify(['rhythm', lang, kind, paragraph.heading, paragraph.text])).digest('hex').slice(0, 16);

/** The native passages the rhythm reader is calibrated on: those of `minSentences` sentences or more, at most `max`, spread evenly over the file. */
export function calibrationParagraphs(ex, minSentences, max) {
  const all = [];
  for (const s of ex.sources) for (const p of s.passages) if (splitSentences(p).length >= minSentences) all.push(p);
  const pick = all.length <= max ? all : Array.from({ length: max }, (_, i) => all[Math.floor((i * all.length) / max)]);
  return pick.map((text, i) => ({ p: i + 1, lines: null, text, heading: null }));
}

/** The key a line's verdict is kept under for a later read of the same text: its words, its passage, the language and the kind. */
export const lineKey = (line, lang, kind) => createHash('sha256').update(JSON.stringify([lang, kind, line.heading, line.text, line.context])).digest('hex').slice(0, 16);

/** The verdicts of an earlier read that still hold: by key, those that did not end in an error; its `lines`, or its `paragraphs`. */
export function previousVerdicts(previous, part = 'lines') {
  const out = new Map();
  if (!previous || !Array.isArray(previous[part])) return out;
  for (const l of previous[part]) if (l.key && l.verdict && l.verdict !== 'error') out.set(l.key, l);
  return out;
}

/** The most requests a read may send: every line and paragraph read, then every one flagged given all its runs. */
export const worstCase = (items, runs) => items * runs;

/** The reader's state in a language, in one line, from the calibration kept and the examples file now. */
export function calibrationLine(cal, { lang, examplesHash, model }) {
  const L = languageName(lang);
  if (!examplesHash) return `The reader is not calibrated for ${L}: there is no native examples file yet, so a FAIL may be the reader's ear and not the text's.`;
  if (!cal) return `The reader is not calibrated for ${L} yet: \`native-check calibrate\` reads the native examples through it.`;
  if (cal.examplesHash !== examplesHash || cal.model !== model || !Array.isArray(cal.flat)) return `The reader's calibration for ${L} is out of date (the examples, the model or the reader changed since ${cal.date}): \`native-check calibrate\` again.`;
  const para = (k) => `${k} paragraph${k === 1 ? '' : 's'}`;
  if (cal.failed.length || cal.flat.length) {
    const what = [
      cal.failed.length ? `${cal.failed.length} of ${cal.read} native sentences failed` : null,
      cal.flat.length ? `${cal.flat.length} of ${para(cal.rhythmRead)} read as flat` : null,
    ].filter(Boolean).join(', and ');
    return `The reader is too strict in ${L}: ${what} on ${cal.date}, so read ${[cal.failed.length ? 'a FAIL' : null, cal.flat.length ? 'a FLAT' : null].filter(Boolean).join(' or ')} as advice.`;
  }
  const rhythm = cal.rhythmRead ? `, and ${para(cal.rhythmRead)} kept their rhythm` : ', and no passage was long enough to try the rhythm on';
  return `The reader is calibrated for ${L}: ${cal.read} native sentences passed${rhythm}, on ${cal.date} (${cal.model}).`;
}

/** The report a person reads: the counts, the reader's calibration, then each line that fails or would be edited: what gives it away (one explanation for each question that failed it; an edit's words that are off) and its rewrites; then each paragraph whose rhythm is flat, with what makes it so and its rewrites. */
export function formatReading(result, { calibration } = {}) {
  const L = languageName(result.lang);
  const n = (v) => result.lines.filter((l) => l.verdict === v).length;
  const out = [
    `A blind native reader (${L}, ${result.kind}) read ${result.lines.length} lines: ${n('fail')} fail, ${n('edit')} to edit, ${n('pass')} pass${n('error') ? `, ${n('error')} not read` : ''}${result.reused ? ` (${result.reused} kept from the earlier read)` : ''}.`,
  ];
  const paragraphs = result.paragraphs ?? [];
  if (paragraphs.length) {
    const m = (v) => paragraphs.filter((x) => x.verdict === v).length;
    out.push(
      `It read ${paragraphs.length} paragraph${paragraphs.length === 1 ? '' : 's'} for rhythm: ${m('flat')} flat, ${m('pass')} pass${m('error') ? `, ${m('error')} not read` : ''}${result.reusedParagraphs ? ` (${result.reusedParagraphs} kept from the earlier read)` : ''}.`,
    );
  }
  if (calibration) out.push(calibration);
  for (const l of result.lines) {
    if (l.verdict === 'pass') continue;
    out.push('');
    if (l.verdict === 'error') {
      out.push(`NOT READ ${l.n}  ${l.text}`, `   ${l.error}`);
      continue;
    }
    const why = [l.carriedOverRuns * 2 > l.runs ? 'carried over' : null, l.generatedRuns * 2 > l.runs ? 'reads as generated' : null].filter(Boolean).join(', ');
    out.push(`${l.verdict === 'fail' ? 'FAIL' : 'edit'} ${l.n}${l.heading ? ' (heading)' : ''}  ${l.text}`);
    out.push(`   runs: ${l.runs} · carried over ${l.carriedOverRuns} · generated ${l.generatedRuns}${why ? ` → ${why}` : ''}`);
    if (result.lang !== 'en' && l.backTranslation) out.push(`   in English: ${l.backTranslation}`);
    // One explanation a question: each run words the same finding its own way, and the JSON keeps them all.
    if (l.carriedOver[0]) out.push(`   ✗ carried over: ${l.carriedOver[0]}`);
    if (l.generatedWords[0]) out.push(`   ◆ generated: ${l.generatedWords[0]}`);
    if (!l.carriedOver.length && !l.generatedWords.length) for (const p of l.problems) out.push(`   · ${p.words}: ${p.why}`);
    for (const r of l.rewrites) out.push(`   → (${r.count}×) ${r.text}${result.lang !== 'en' && r.backTranslation ? `  [${r.backTranslation}]` : ''}`);
  }
  for (const x of paragraphs) {
    if (x.verdict === 'pass') continue;
    const at = `paragraph ${x.p} (lines ${x.lines[0]}–${x.lines[1]})`;
    out.push('');
    if (x.verdict === 'error') {
      out.push(`NOT READ ${at}  ${x.text}`, `   ${x.error}`);
      continue;
    }
    out.push(`FLAT ${at}  ${x.text}`, `   runs: ${x.runs} · flat ${x.flatRuns}`);
    if (result.lang !== 'en' && x.backTranslation) out.push(`   in English: ${x.backTranslation}`);
    if (x.flatWords[0]) out.push(`   ≈ flat: ${x.flatWords[0]}`);
    for (const r of x.rewrites) out.push(`   → (${r.count}×) ${r.text}${result.lang !== 'en' && r.backTranslation ? `  [${r.backTranslation}]` : ''}`);
  }
  if (result.spent) out.push('', `Spent: ${result.spent.calls} calls · $${result.spent.usd.toFixed(2)} at API list prices (on a Claude plan they draw on the plan instead) · ${result.model}`);
  return out.join('\n');
}

// ── The native examples ──────────────────────────────────────────────────────────

/**
 * A native examples file read: { lang (from its title), written, sources: [{ name, url,
 * read, passages }] }. Each `## <name> — <address>` section is one page; its `Read
 * <date>.` line says when it was read; each run of `>` lines is one passage.
 */
export function parseExamples(text) {
  const lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n');
  const title = /^#\s+Native examples:\s*([a-z]{2})\b/i.exec(lines.find((l) => l.startsWith('# ')) ?? '');
  const written = /Written (\d{4}-\d{2}-\d{2})/.exec(text ?? '')?.[1] ?? null;
  const sources = [];
  let cur = null;
  let quote = null;
  const end = () => {
    if (cur && quote) cur.passages.push(quote.join(' ').replace(/\s+/g, ' ').trim());
    quote = null;
  };
  for (const raw of lines) {
    const line = raw.trim();
    const h = /^##\s+(.+?)\s*$/.exec(line);
    if (h) {
      end();
      const [name, url] = h[1].split(/\s+[—–]\s+/);
      cur = { name: (url ? name : '').trim(), url: (url ?? name).trim(), read: null, passages: [] };
      sources.push(cur);
      continue;
    }
    if (!cur) continue;
    if (line.startsWith('>')) {
      (quote ??= []).push(line.replace(/^>\s?/, ''));
      continue;
    }
    end();
    const r = /^Read (\d{4}-\d{2}-\d{2})\b/.exec(line);
    if (r) cur.read = r[1];
  }
  end();
  return { lang: title ? title[1].toLowerCase() : null, written, sources };
}

const hostOf = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return null;
  }
};

/**
 * The problems of a native examples file, one line each: its title names the language,
 * every page has an https address and the date it was read (never after today), none is
 * on the product's own domains, every passage is real prose (`minChars` or more), and
 * there are `minPassages` passages or more from `minSites` sites or more.
 */
export function checkExamples(ex, { lang, ownDomains = [], today, minPassages, minSites, minChars = 40 }) {
  const out = [];
  if (ex.lang !== lang) out.push(`the title says "${ex.lang ?? 'no language'}"; it must read "# Native examples: ${lang}"`);
  const own = ownDomains.map((d) => d.toLowerCase().replace(/^www\./, ''));
  ex.sources.forEach((s, i) => {
    const at = `page ${i + 1} (${s.url || 'no address'})`;
    const host = hostOf(s.url);
    if (!host || !/^https:\/\//.test(s.url)) out.push(`${at}: its heading needs "<name> — <https address>"`);
    else if (own.some((d) => host === d || host.endsWith(`.${d}`))) out.push(`${at}: it is the product's own site; examples come from sites first written in the language by others`);
    if (!s.read) out.push(`${at}: it needs a "Read <YYYY-MM-DD>." line`);
    else if (today && s.read > today) out.push(`${at}: read ${s.read}, after today`);
    if (!s.passages.length) out.push(`${at}: it quotes no passage ("> …" lines)`);
    s.passages.forEach((p, j) => {
      if (p.length < minChars) out.push(`${at}: passage ${j + 1} is ${p.length} characters; quote at least ${minChars}, whole sentences as the page has them`);
    });
  });
  const passages = ex.sources.reduce((a, s) => a + s.passages.length, 0);
  const sites = new Set(ex.sources.map((s) => hostOf(s.url)).filter(Boolean)).size;
  if (passages < minPassages) out.push(`${passages} passages; the reader is calibrated on ${minPassages} or more`);
  if (sites < minSites) out.push(`${sites} sites; quote ${minSites} or more, so no one site's voice stands for the language`);
  return out;
}

const normalise = (s) => String(s ?? '').replace(/[“”„«»]/g, '"').replace(/[‘’‚]/g, "'").replace(/[\u00a0\s]+/g, ' ').trim().toLowerCase();

/** Whether a page's text holds a passage as quoted (quotes and spaces aside). */
export const pageHolds = (pageText, passage) => normalise(pageText).includes(normalise(passage));

/** The native sentences the reader is calibrated on: every sentence of the passages, at most `max`, spread evenly over the file; each with its passage as context. */
export function calibrationLines(ex, max) {
  const all = [];
  for (const s of ex.sources) for (const p of s.passages) for (const t of splitSentences(p)) all.push({ text: t, context: p, heading: false });
  const pick = all.length <= max ? all : Array.from({ length: max }, (_, i) => all[Math.floor((i * all.length) / max)]);
  return pick.map((l, i) => ({ ...l, n: i + 1 }));
}

/** A short fingerprint of a file's text. */
export const textHash = (text) => createHash('sha256').update(String(text)).digest('hex').slice(0, 16);

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', bdquo: '„', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', sbquo: '‚', laquo: '«', raquo: '»' };

/** A page's prose as it renders, one block a line: no scripts, styles or markup, its entities decoded. Passages are quoted from this, never from a summary of the page. */
export function pageParagraphs(html) {
  return String(html ?? '')
    .replace(/\s+/g, ' ')
    .replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/?(p|h[1-6]|li|div|section|article|blockquote|tr|td|th|header|footer|main|nav|aside|ul|ol|figure|figcaption|dd|dt)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m)
    .split('\n')
    .map((l) => l.replace(/[\u00a0\s]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}
