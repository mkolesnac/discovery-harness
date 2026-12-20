/**
 * native-check: a text cut into the lines a reader judges, the reader's brief and call,
 * its verdicts folded by majority, the native examples' form and rules (pure); then the
 * tool in the fixture, with a stand-in for the Claude Code CLI (tests/fixtures/fake-claude.mjs).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, describe, expect, test } from 'vitest';

import {
  calibrationLine,
  calibrationLines,
  calibrationParagraphs,
  checkExamples,
  foldRhythm,
  foldRuns,
  languageName,
  needsMoreRhythmRuns,
  needsMoreRuns,
  pageHolds,
  pageParagraphs,
  parseExamples,
  plainLine,
  previousVerdicts,
  readerBrief,
  readerCall,
  readerLines,
  rhythmBrief,
  rhythmCall,
  rhythmParagraphs,
  rhythmVerdictOf,
  splitSentences,
  verdictOf,
} from '../../lib/native.mjs';
import { PLUGIN_ROOT, cleanup, makeProject, run, tempDir } from '../../tests/helpers.mjs';

afterAll(cleanup);

const FAKE = join(PLUGIN_ROOT, 'tests', 'fixtures', 'fake-claude.mjs');
const v = (o = {}) => ({ carriedOver: false, carriedOverWords: '', generated: false, generatedWords: '', rewrite: 'x', difference: 'none', problems: [], backTranslation: 'x', rewriteBackTranslation: 'x', ...o });
const LINE = { n: 1, heading: false, text: 'Bill the minimum.', context: 'Bill the minimum.' };

describe('a text cut into lines', () => {
  test('sentences end at a stop before a capital, never after an abbreviation, an initial or a day', () => {
    expect(splitSentences('Bill the minimum, e.g. 40 dollars. Then send it! Is it due? Yes.')).toEqual(['Bill the minimum, e.g. 40 dollars.', 'Then send it!', 'Is it due?', 'Yes.']);
    expect(splitSentences('Splatnost je 1. Ledna, viz např. Zákon č. 235/2004 Sb., jak platí. Pak zaplatíte.')).toEqual(['Splatnost je 1. Ledna, viz např. Zákon č. 235/2004 Sb., jak platí.', 'Pak zaplatíte.']);
    expect(splitSentences('J. Smith wrote it in 2025. The rule held.')).toEqual(['J. Smith wrote it in 2025.', 'The rule held.']);
    expect(splitSentences('He said "Bill it." Then he left.')).toEqual(['He said "Bill it."', 'Then he left.']);
  });

  test('a line is read as its words: no link, emphasis, code mark or citation', () => {
    expect(plainLine('Bill **every** [client](https://x.example) the `minimum` [source: https://a.example, read 2026-12-17]')).toBe('Bill every client the minimum');
  });

  test('headings whole, paragraphs and items by sentence; code, tables and images left out', () => {
    const md = '---\ntitle: x\n---\n# A title\n\nOne. Two here.\n\n- An item.\n\n| a | b |\n| --- | --- |\n| c | d |\n\n```\nCode. More.\n```\n\n![a](b.png)\n';
    const lines = readerLines(md, 'page');
    expect(lines.map((l) => [l.n, l.heading, l.text])).toEqual([
      [1, true, 'A title'],
      [2, false, 'One.'],
      [3, false, 'Two here.'],
      [4, false, 'An item.'],
    ]);
    expect(lines[0].context).toBe('A title\n\nOne. Two here.');
    expect(lines[3].context).toBe('A title\n\nAn item.');
  });

  test('a question set is read by its questions alone', () => {
    const set = readFileSync(join(PLUGIN_ROOT, 'tests', 'fixtures', 'wordbill', 'project', 'discovery', 'questions.md'), 'utf8');
    const lines = readerLines(set, 'question');
    expect(lines).toHaveLength(6);
    expect(lines[0].text).toBe("What's the best invoicing software for freelance translators?");
    expect(readerLines('- How do I bill a minimum\n- Which app counts words?', 'question').map((l) => l.text)).toEqual(['How do I bill a minimum', 'Which app counts words?']);
  });
});

describe('the reader', () => {
  test('its brief names the language, the kind of text, the product and its readers, and the two deciding questions', () => {
    const b = readerBrief({ lang: 'cs', kind: 'page', product: 'Wordbill', paragraph: 'Invoicing for translators.', readers: 'The freelance translator', market: 'CZ' });
    expect(languageName('cs')).toBe('Czech');
    expect(b).toContain('native Czech writer');
    expect(b).toContain("an article on Wordbill's own website");
    expect(b).toContain('carried over from English');
    expect(b).toContain('"generated"');
    expect(b).toContain('Who reads it: The freelance translator');
    const q = readerBrief({ lang: 'en', kind: 'question', product: 'Wordbill', market: 'US' });
    expect(q).toContain('The text is questions a buyer of a product like Wordbill types to an AI assistant');
    expect(q).toContain('as a buyer in US would type it');
    expect(q).toContain('carried over from another language');
    expect(q).toContain('when an English reader would sense');
  });

  test('its call is blind: the brief alone as the system prompt, no tools, settings, MCP servers or saved session', () => {
    const { args, input } = readerCall({ model: 'm', brief: 'B', line: { ...LINE, heading: true } });
    expect(args.slice(0, 4)).toEqual(['-p', '--model', 'm', '--system-prompt']);
    expect(args[args.indexOf('--system-prompt') + 1]).toBe('B');
    expect(args[args.indexOf('--tools') + 1]).toBe('');
    expect(args[args.indexOf('--setting-sources') + 1]).toBe('');
    expect(args).toContain('--strict-mcp-config');
    expect(args).toContain('--no-session-persistence');
    expect(input).toMatch(/context, not judged\):\nBill the minimum\.\n\nThe heading to judge:\nBill the minimum\.$/);
  });

  test('a verdict is read from structured output or from JSON text; an unchanged rewrite is no difference', () => {
    const out = { carried_over: 'no', carried_over_words: '', generated: 'yes', generated_words: 'w', rewrite: 'Bill the  minimum!', difference: 'material', problems: [], back_translation: 'b', rewrite_back_translation: 'c' };
    expect(verdictOf({ structured_output: out }, LINE)).toMatchObject({ generated: true, difference: 'none' });
    expect(verdictOf({ result: `\`\`\`json\n${JSON.stringify({ ...out, rewrite: 'Charge it.' })}\n\`\`\`` }, LINE)).toMatchObject({ difference: 'material', rewrite: 'Charge it.' });
    expect(() => verdictOf({ is_error: true, subtype: 'error_max_turns' }, LINE)).toThrow(/error_max_turns/);
    expect(() => verdictOf({ is_error: true, subtype: 'success', result: 'Not signed in' }, LINE)).toThrow(/an error \(Not signed in\)/);
    expect(() => verdictOf({ structured_output: { verdict: 'x' } }, LINE)).toThrow(/no carried_over/);
  });

  test('a line flagged once is read again; the majority decides each question on its own', () => {
    expect(needsMoreRuns({ verdict: v() })).toBe(false);
    expect(needsMoreRuns({ verdict: v({ difference: 'material' }) })).toBe(true);
    expect(needsMoreRuns({ error: 'x' })).toBe(true);
    const carried = v({ carriedOver: true, carriedOverWords: 'w', rewrite: 'r', difference: 'material', problems: [{ words: 'w', why: 'y' }] });
    expect(foldRuns(LINE, [{ verdict: carried }, { verdict: carried }, { verdict: v() }])).toMatchObject({ verdict: 'fail', carriedOverRuns: 2, runs: 3, carriedOver: ['w'], rewrites: [{ text: 'r', count: 2 }] });
    expect(foldRuns(LINE, [{ verdict: carried }, { verdict: v() }, { verdict: v() }])).toMatchObject({ verdict: 'pass', problems: [], rewrites: [] });
    const edit = v({ rewrite: 'e', difference: 'material' });
    expect(foldRuns(LINE, [{ verdict: edit }, { verdict: edit }, { verdict: carried }]).verdict).toBe('edit');
    expect(foldRuns(LINE, [{ verdict: carried }, { error: 'timeout' }]).verdict).toBe('fail');
    expect(foldRuns(LINE, [{ error: 'timeout' }])).toMatchObject({ verdict: 'error', error: 'timeout' });
  });

  test('an earlier read keeps the verdicts that did not end in an error', () => {
    const kept = previousVerdicts({ lines: [{ key: 'a', verdict: 'pass' }, { key: 'b', verdict: 'error' }], paragraphs: [{ key: 'c', verdict: 'flat' }] });
    expect([...kept.keys()]).toEqual(['a']);
    expect([...previousVerdicts({ paragraphs: [{ key: 'c', verdict: 'flat' }] }, 'paragraphs').keys()]).toEqual(['c']);
    expect(previousVerdicts({ lines: [] }, 'paragraphs').size).toBe(0);
  });
});

describe('the rhythm reader', () => {
  const PARA = { p: 1, lines: [2, 4], text: 'One. Two. Three.', heading: 'A title' };
  const r = (o = {}) => ({ flat: false, flatWords: '', rewrite: null, backTranslation: 'b', rewriteBackTranslation: '', ...o });

  test('it reads paragraphs of three sentences or more, with the heading above and the lines they hold; never lists or questions', () => {
    const md = '# A title\n\nOne. Two here.\n\nThree. Four. Five.\n\n- An item. Two. Three.\n\n## Next\n\nSix. Seven. Eight. Nine.\n';
    const lines = readerLines(md, 'page');
    const ps = rhythmParagraphs(md, 'page', 3);
    expect(ps.map((x) => [x.p, x.lines, x.sentences, x.heading])).toEqual([
      [1, [4, 6], 3, 'A title'],
      [2, [11, 14], 4, 'Next'],
    ]);
    expect(lines.filter((l) => l.n >= 11 && l.n <= 14).map((l) => l.text)).toEqual(['Six.', 'Seven.', 'Eight.', 'Nine.']);
    expect(rhythmParagraphs(md, 'question', 3)).toEqual([]);
    expect(rhythmParagraphs('Four. Five.', 'page', 3)).toEqual([]);
  });

  test('its brief asks one question, about rhythm alone, and its call is as blind as a line\'s', () => {
    const b = rhythmBrief({ lang: 'cs', kind: 'post', product: 'Wordbill', paragraph: 'Invoicing for translators.', readers: 'The freelance translator' });
    expect(b).toContain('native Czech writer');
    expect(b).toContain("a post on Wordbill's own social profile");
    expect(b).toContain('"flat": "yes" when the paragraph\'s rhythm is flat or monotonous');
    expect(b).toContain('Plain or dull writing is not "yes"');
    expect(b).toContain('no sentence varied only to vary it');
    const { args, input } = rhythmCall({ model: 'm', brief: 'B', paragraph: PARA });
    expect(args[args.indexOf('--system-prompt') + 1]).toBe('B');
    expect(args[args.indexOf('--tools') + 1]).toBe('');
    expect(args).toContain('--strict-mcp-config');
    expect(JSON.parse(args[args.indexOf('--json-schema') + 1]).required).toContain('flat');
    expect(input).toBe('The heading it stands under (context, not judged):\nA title\n\nThe paragraph to judge:\nOne. Two. Three.');
    expect(rhythmCall({ model: 'm', brief: 'B', paragraph: { ...PARA, heading: null } }).input).toBe('The paragraph to judge:\nOne. Two. Three.');
  });

  test('a verdict is read; an unchanged rewrite is none', () => {
    const out = { flat: 'yes', flat_words: 'w', rewrite: 'One, two, three.', back_translation: 'b', rewrite_back_translation: 'c' };
    expect(rhythmVerdictOf({ structured_output: out }, PARA)).toMatchObject({ flat: true, rewrite: 'One, two, three.' });
    expect(rhythmVerdictOf({ structured_output: { ...out, flat: 'no', rewrite: 'One.  Two. Three.' } }, PARA)).toMatchObject({ flat: false, rewrite: null });
    expect(() => rhythmVerdictOf({ structured_output: { flat: 'yes' } }, PARA)).toThrow(/no rewrite/);
  });

  test('a paragraph found flat once is read again, and the majority decides', () => {
    expect(needsMoreRhythmRuns({ verdict: r() })).toBe(false);
    expect(needsMoreRhythmRuns({ verdict: r({ flat: true }) })).toBe(true);
    expect(needsMoreRhythmRuns({ error: 'x' })).toBe(true);
    const flat = r({ flat: true, flatWords: 'same length', rewrite: 'One, two, three.' });
    expect(foldRhythm(PARA, [{ verdict: flat }, { verdict: flat }, { verdict: r() }])).toMatchObject({ verdict: 'flat', runs: 3, flatRuns: 2, flatWords: ['same length'], rewrites: [{ text: 'One, two, three.', count: 2 }] });
    expect(foldRhythm(PARA, [{ verdict: flat }, { verdict: r() }, { verdict: r() }])).toMatchObject({ verdict: 'pass', flatWords: [], rewrites: [] });
    expect(foldRhythm(PARA, [{ error: 'timeout' }])).toMatchObject({ verdict: 'error', error: 'timeout' });
  });
});

describe('the native examples', () => {
  const text = readFileSync(join(PLUGIN_ROOT, 'tests', 'fixtures', 'wordbill', 'project', 'discovery', 'native', 'en.md'), 'utf8');
  const opts = { lang: 'en', ownDomains: ['wordbill.example'], today: '2026-12-17', minPassages: 12, minSites: 3, minChars: 40 };

  test("the fixture's file has its pages, dates and passages, and keeps to the rules", () => {
    const ex = parseExamples(text);
    expect(ex).toMatchObject({ lang: 'en', written: '2026-12-17' });
    expect(ex.sources.map((s) => [s.name, s.read, s.passages.length])).toEqual([
      ["Translators' Guild", '2026-12-17', 4],
      ['Linguist Life', '2026-12-17', 4],
      ['Freelance Desk', '2026-12-17', 4],
    ]);
    expect(checkExamples(ex, opts)).toEqual([]);
  });

  test("a file in another language, on the product's own site, undated, thin or from one site is refused", () => {
    const bad = '# Native examples: cs\n\n## Wordbill — https://blog.wordbill.example/a\n\n> Short.\n\n## X — http://x.example/a\nRead 2027-01-01.\n';
    expect(checkExamples(parseExamples(bad), opts)).toEqual([
      'the title says "cs"; it must read "# Native examples: en"',
      "page 1 (https://blog.wordbill.example/a): it is the product's own site; examples come from sites first written in the language by others",
      'page 1 (https://blog.wordbill.example/a): it needs a "Read <YYYY-MM-DD>." line',
      'page 1 (https://blog.wordbill.example/a): passage 1 is 6 characters; quote at least 40, whole sentences as the page has them',
      'page 2 (http://x.example/a): its heading needs "<name> — <https address>"',
      'page 2 (http://x.example/a): read 2027-01-01, after today',
      'page 2 (http://x.example/a): it quotes no passage ("> …" lines)',
      '1 passages; the reader is calibrated on 12 or more',
      '2 sites; quote 3 or more, so no one site\'s voice stands for the language',
    ]);
  });

  test("a page's prose is read as it renders, and a passage is held whatever its quotes and spaces", () => {
    const page = pageParagraphs('<html><head><style>p{}</style></head><body><h1>Title</h1><p>It&#8217;s due\n   on the day.</p><script>x</script><ul><li>One&nbsp;item</li></ul></body></html>');
    expect(page).toBe("Title\nIt’s due on the day.\nOne item");
    expect(pageHolds(page, "It's due on the day.")).toBe(true);
    expect(pageHolds(page, 'It is due.')).toBe(false);
  });

  test('the reader is calibrated on native sentences spread over the file', () => {
    const ex = parseExamples(text);
    const all = calibrationLines(ex, 100);
    expect(all.length).toBeGreaterThan(12);
    const some = calibrationLines(ex, 5);
    expect(some.map((l) => l.n)).toEqual([1, 2, 3, 4, 5]);
    expect(some[0].text).toBe('Most agencies will not pay an invoice that leaves out the word count.');
    const passages = calibrationParagraphs(ex, 3, 8);
    expect(passages.map((x) => x.text.slice(0, 20))).toEqual(['Small jobs are where', 'Late payment is rare']);
    expect(calibrationParagraphs(ex, 3, 1)).toHaveLength(1);
  });

  test("the reader's calibration, in one line", () => {
    const cal = { examplesHash: 'h', model: 'm', date: '2026-12-17', read: 20, failed: [], rhythmRead: 2, flat: [] };
    expect(calibrationLine(null, { lang: 'cs', examplesHash: null, model: 'm' })).toMatch(/not calibrated for Czech: there is no native examples file/);
    expect(calibrationLine(null, { lang: 'cs', examplesHash: 'h', model: 'm' })).toMatch(/not calibrated for Czech yet/);
    expect(calibrationLine(cal, { lang: 'cs', examplesHash: 'h2', model: 'm' })).toMatch(/out of date/);
    expect(calibrationLine({ ...cal, flat: undefined, rhythmRead: undefined }, { lang: 'cs', examplesHash: 'h', model: 'm' })).toMatch(/out of date \(the examples, the model or the reader changed/);
    expect(calibrationLine({ ...cal, failed: [{ text: 'x' }] }, { lang: 'cs', examplesHash: 'h', model: 'm' })).toBe('The reader is too strict in Czech: 1 of 20 native sentences failed on 2026-12-17, so read a FAIL as advice.');
    expect(calibrationLine({ ...cal, failed: [{ text: 'x' }], flat: [{ text: 'y' }] }, { lang: 'cs', examplesHash: 'h', model: 'm' })).toBe(
      'The reader is too strict in Czech: 1 of 20 native sentences failed, and 1 of 2 paragraphs read as flat on 2026-12-17, so read a FAIL or a FLAT as advice.',
    );
    expect(calibrationLine(cal, { lang: 'cs', examplesHash: 'h', model: 'm' })).toBe('The reader is calibrated for Czech: 20 native sentences passed, and 2 paragraphs kept their rhythm, on 2026-12-17 (m).');
    expect(calibrationLine({ ...cal, rhythmRead: 0 }, { lang: 'cs', examplesHash: 'h', model: 'm' })).toMatch(/passed, and no passage was long enough to try the rhythm on, on/);
  });
});

describe('native-check in the fixture', () => {
  const DRAFT = [
    '# Invoice an agency per word, with a minimum fee',
    '',
    'Multiply the source word count by the per-word rate. Translators type invoices in the evening hours.',
    '',
    'Wordbill bills a job in a minute only. It sends every invoice the day you deliver.',
    '',
    'Wordbill counts the source words. Wordbill applies the minimum fee. Wordbill sends the invoice.',
    '',
  ].join('\n');
  const FLAT = 'Wordbill counts the source words. Wordbill applies the minimum fee. Wordbill sends the invoice.';
  const VARIED = 'Wordbill counts the source words. Where a job falls under your minimum fee, it bills the minimum, so a short certificate still pays for your time. Then the invoice goes out.';

  const setup = () => {
    const p = makeProject();
    const log = join(tempDir('dsh-claude-'), 'calls.jsonl');
    const env = { ...p.env, DISCOVERY_HARNESS_CLAUDE: FAKE, FAKE_CLAUDE_LOG: log };
    const file = join(p.dir, 'draft.md');
    writeFileSync(file, DRAFT);
    const calls = () => readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    return { ...p, env, file, calls };
  };

  test('each line is read alone, outside the project; a carried-over line fails, an awkward one is an edit, a flat paragraph is flagged', () => {
    const { dir, env, file, calls } = setup();
    const out = join(dir, 'read.json');
    const r = run(['native-check', 'text', file, '--kind', 'page', '--out', out], { cwd: dir, env });
    expect(r.status, r.stderr).toBe(1);
    expect(r.stdout).toContain('A blind native reader (English, page) read 8 lines: 1 fail, 1 to edit, 6 pass.\nIt read 1 paragraph for rhythm: 1 flat, 0 pass.');
    expect(r.stdout).toContain('The reader is not calibrated for English yet');
    expect(r.stdout).toMatch(/FAIL 3 {2}Translators type invoices in the evening hours\.\n {3}runs: 3 · carried over 3 · generated 0 → carried over\n {3}✗ carried over: "in the evening hours": a calque/);
    expect(r.stdout).toContain('→ (3×) Translators type invoices in an evening.');
    expect(r.stdout.match(/✗ carried over/g)).toHaveLength(1);
    expect(r.stdout).not.toContain('· in the evening hours: nobody says it so');
    expect(r.stdout).toContain('· a minute only: word order');
    expect(r.stdout).toMatch(/edit 4 {2}Wordbill bills a job in a minute only\./);
    expect(r.stdout).toMatch(/FLAT paragraph 1 \(lines 6–8\) {2}Wordbill counts the source words\. Wordbill applies[^\n]*\n {3}runs: 3 · flat 3\n {3}≈ flat: every sentence opens with "wordbill"/);
    expect(r.stdout).toContain('→ (3×) Wordbill counts the source words, then applies the minimum fee, and sends the invoice.');
    expect(r.stdout).toMatch(/Spent: 15 calls · \$0\.15 at API list prices/);
    const c = calls();
    expect(c).toHaveLength(15);
    const rhythm = c.filter((x) => x.input.includes('The paragraph to judge:'));
    expect(rhythm).toHaveLength(3);
    expect(rhythm[0].input).toBe(`The heading it stands under (context, not judged):\nInvoice an agency per word, with a minimum fee\n\nThe paragraph to judge:\n${FLAT}`);
    expect(rhythm[0].args[rhythm[0].args.indexOf('--system-prompt') + 1]).toContain('flat or monotonous');
    expect(rhythm.every((x) => x.cwd.startsWith(tmpdir()) && x.args.includes('--strict-mcp-config'))).toBe(true);
    expect(c.every((x) => x.cwd === tmpdir() || x.cwd.startsWith(tmpdir()))).toBe(true);
    expect(c.every((x) => !x.cwd.startsWith(dir))).toBe(true);
    expect(c[0].args).toContain('--strict-mcp-config');
    expect(c[0].args[c[0].args.indexOf('--model') + 1]).toBe('claude-opus-5-5');
    expect(c[0].args[c[0].args.indexOf('--system-prompt') + 1]).toContain('Who reads it: The freelance translator');
    const saved = JSON.parse(readFileSync(out, 'utf8'));
    expect(saved.lines.map((l) => l.verdict)).toEqual(['pass', 'pass', 'fail', 'edit', 'pass', 'pass', 'pass', 'pass']);
    expect(saved.paragraphs).toMatchObject([{ p: 1, lines: [6, 8], verdict: 'flat', flatRuns: 3 }]);

    // The line and the paragraph rewritten, read again: they and the lines whose passage holds them are sent, the paragraph that did not change is kept.
    writeFileSync(file, DRAFT.replace('Translators type invoices in the evening hours.', 'Translators lose an evening a month to invoices.').replace(FLAT, VARIED));
    const again = run(['native-check', 'text', file, '--kind', 'page', '--previous', out, '--json'], { cwd: dir, env });
    expect(again.status, again.stderr).toBe(0);
    const res = JSON.parse(again.stdout);
    expect(res).toMatchObject({ reused: 2, reusedParagraphs: 0, spent: { calls: 7 } });
    expect(res.lines.map((l) => l.verdict)).toEqual(['pass', 'pass', 'pass', 'edit', 'pass', 'pass', 'pass', 'pass']);
    expect(res.paragraphs.map((x) => x.verdict)).toEqual(['pass']);

    // Read once more unchanged: the paragraph's verdict is kept too, and nothing is sent.
    writeFileSync(out, again.stdout);
    const same = JSON.parse(run(['native-check', 'text', file, '--kind', 'page', '--previous', out, '--json'], { cwd: dir, env }).stdout);
    expect(same).toMatchObject({ reused: 8, reusedParagraphs: 1, spent: { calls: 0 } });
    expect(same.paragraphs).toMatchObject([{ p: 1, lines: [6, 8], verdict: 'pass' }]);

    // A flat paragraph alone fails the read.
    writeFileSync(file, `${FLAT}\n`);
    const flat = run(['native-check', 'text', file, '--kind', 'changelog', '--json'], { cwd: dir, env });
    expect(flat.status).toBe(1);
    expect(JSON.parse(flat.stdout).paragraphs.map((x) => x.verdict)).toEqual(['flat']);
  });

  test('the brief alone; a read over its cap stops before anything is sent; no CLI, no read', () => {
    const { dir, env, file } = setup();
    const brief = run(['native-check', 'text', '--kind', 'mention', '--print-brief', '--lang', 'cs'], { cwd: dir, env });
    expect(brief.status).toBe(0);
    expect(brief.stdout).toMatch(/^You are a native Czech writer[\s\S]*a reply, a listing or a note the maker of Wordbill writes on another site/);
    expect(brief.stdout).toMatch(/── The rhythm reader's brief ──\n\nYou are a native Czech writer[\s\S]*flat or monotonous/);
    expect(run(['native-check', 'text', '--kind', 'question', '--print-brief'], { cwd: dir, env }).stdout).not.toContain("rhythm reader's brief");
    const cap = run(['native-check', 'text', file, '--kind', 'page', '--max-requests', '10'], { cwd: dir, env });
    expect(cap.status).toBe(1);
    expect(cap.stderr).toMatch(/8 lines and 1 paragraph × up to 3 runs could send 27 requests, over the cap of 10/);
    const none = run(['native-check', 'text', file, '--kind', 'page'], { cwd: dir, env: { ...env, DISCOVERY_HARNESS_CLAUDE: join(dir, 'no-such-claude') } });
    expect(none.status).toBe(4);
    expect(none.stdout).toMatch(/8 not read/);
    expect(none.stdout).toMatch(/1 paragraph for rhythm: 0 flat, 0 pass, 1 not read/);
    expect(none.stdout).toMatch(/could not start the claude CLI \(it is not on the PATH\)/);
    const failing = run(['native-check', 'text', file, '--kind', 'page'], { cwd: dir, env: { ...env, FAKE_CLAUDE_FAIL: '1' } });
    expect(failing.status).toBe(4);
    expect(failing.stdout).toMatch(/without a JSON result: not signed in/);
    expect(failing.stdout).toMatch(/Spent: 9 calls/);
    expect(run(['native-check', 'text', file], { cwd: dir, env }).status).toBe(2);
  });

  test('the native examples are checked, against their pages too, and the reader is calibrated on them', () => {
    const { dir, env, ctx } = setup();
    const ex = run(['native-check', 'examples', '--fetch'], { cwd: dir, env });
    expect(ex.status, ex.stdout).toBe(0);
    expect(ex.stdout).toContain('Native examples for English: 12 passages from 3 pages');
    expect(ex.stdout).toContain('The reader is not calibrated for English yet');
    expect(run(['native-check', 'examples', '--lang', 'cs'], { cwd: dir, env }).stdout).toMatch(/no native examples for Czech yet/);

    const path = join(dir, 'discovery', 'native', 'en.md');
    const text = readFileSync(path, 'utf8');
    writeFileSync(path, text.replace('Put it next to the rate', 'Put it beside the rate'));
    const off = run(['native-check', 'examples', '--fetch', '--json'], { cwd: dir, env });
    expect(off.status).toBe(1);
    expect(JSON.parse(off.stdout).problems).toEqual(['https://translators-guild.example/guides/first-invoice: passage 1 is not on the page as quoted ("Most agencies will not pay an invoice that leaves out the wo…")']);
    writeFileSync(path, text);

    const cal = run(['native-check', 'calibrate'], { cwd: dir, env });
    expect(cal.status, cal.stderr).toBe(0);
    expect(cal.stdout).toMatch(/The reader is calibrated for English: 20 native sentences passed, and 2 paragraphs kept their rhythm, on 2026-12-17 \(claude-opus-5-5\)/);
    expect(JSON.parse(readFileSync(join(ctx.stateDir, 'native', 'calibration-en.json'), 'utf8'))).toMatchObject({ lang: 'en', read: 20, failed: [], rhythmRead: 2, flat: [] });
    expect(run(['native-check', 'examples'], { cwd: dir, env }).stdout).toContain('The reader is calibrated for English');

    const strict = run(['native-check', 'calibrate'], { cwd: dir, env: { ...env, FAKE_CLAUDE_STRICT: '1' } });
    expect(strict.status).toBe(1);
    expect(strict.stdout).toMatch(/too strict in English: 20 of 20 native sentences failed, and 2 of 2 paragraphs read as flat on 2026-12-17, so read a FAIL or a FLAT as advice/);
    expect(strict.stdout).toContain('- failed, though native: Most agencies will not pay an invoice that leaves out the word count.');
    expect(strict.stdout).toContain('- read as flat, though native: Small jobs are where freelancers lose money without noticing.');
  });

  test('doctor says whether drafts can be read', () => {
    const { dir, env } = setup();
    expect(run(['doctor'], { cwd: dir, env }).stdout).toMatch(/ok {4}claude +the program DISCOVERY_HARNESS_CLAUDE names reads each draft as a blind native reader/);
    const { DISCOVERY_HARNESS_CLAUDE, ...bare } = env;
    expect(run(['doctor'], { cwd: dir, env: { ...bare, PATH: '/nonexistent' } }).stdout).toMatch(/LESS {2}claude +the claude CLI is not on PATH: drafts go out unread/);
  });

  test("a page's prose, to quote from", () => {
    const { dir, env } = setup();
    const r = run(['native-check', 'read', 'https://linguistlife.example/2026/billing-small-jobs'], { cwd: dir, env });
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain('I used to spend the last Sunday of every month typing invoices from a spreadsheet. It took me years to admit how much I hated it.\n');
    expect(r.stdout).not.toContain('var x');
  });
});
