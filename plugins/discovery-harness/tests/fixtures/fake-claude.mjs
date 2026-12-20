#!/usr/bin/env node
/**
 * A stand-in for the Claude Code CLI in the tests (`claude -p … --output-format json`):
 * it reads the line to judge from stdin and answers as the blind native reader would,
 * by fixed rules, so no test calls a model. A line holding "in the evening hours" reads
 * as carried over; one holding "seamless" or "not just" reads as generated; one holding
 * "a minute only" would be edited; any other passes. A paragraph read for its rhythm is
 * flat where every sentence opens with the same word. FAKE_CLAUDE_LOG gets one JSON line
 * per call (its arguments, where it ran, and its stdin); FAKE_CLAUDE_FAIL makes every
 * call fail; FAKE_CLAUDE_STRICT fails every line and finds every paragraph flat.
 */
import { appendFileSync } from 'node:fs';

let input = '';
for await (const chunk of process.stdin) input += chunk;
const args = process.argv.slice(2);
if (process.env.FAKE_CLAUDE_LOG) appendFileSync(process.env.FAKE_CLAUDE_LOG, `${JSON.stringify({ args, cwd: process.cwd(), input })}\n`);
if (process.env.FAKE_CLAUDE_FAIL) {
  process.stderr.write('not signed in\n');
  process.exit(1);
}
const paragraph = input.split(/\nThe paragraph to judge:\n|^The paragraph to judge:\n/)[1]?.trim();
if (paragraph !== undefined) {
  const openings = paragraph.split(/(?<=[.!?])\s+/).map((s) => s.split(/\s+/)[0].toLowerCase());
  const flat = process.env.FAKE_CLAUDE_STRICT || (openings.length > 2 && openings.every((o) => o === openings[0]));
  const rewrite = flat ? paragraph.replace(/\. (\S+) /g, ', then ').replace(/, then ([^,]*)$/, ', and $1') : paragraph;
  const r = { flat: flat ? 'yes' : 'no', flat_words: flat ? `every sentence opens with "${openings[0]}" and runs the same length` : '', rewrite, back_translation: paragraph, rewrite_back_translation: rewrite };
  process.stdout.write(JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: '', structured_output: r, total_cost_usd: 0.01, usage: { input_tokens: 700, output_tokens: 300 } }));
} else {
  const line = input.split(/\n(?:The heading to judge|The line to judge):\n/)[1]?.trim() ?? '';
  const v = { carried_over: 'no', carried_over_words: '', generated: 'no', generated_words: '', rewrite: line, difference: 'none', problems: [], back_translation: line, rewrite_back_translation: line };
  if (/in the evening hours/.test(line) || process.env.FAKE_CLAUDE_STRICT) {
    Object.assign(v, { carried_over: 'yes', carried_over_words: '"in the evening hours": a calque', rewrite: line.replace('in the evening hours', 'in an evening'), difference: 'material', problems: [{ words: 'in the evening hours', why: 'nobody says it so' }] });
  } else if (/seamless|not just/.test(line)) {
    Object.assign(v, { generated: 'yes', generated_words: '"seamless": a stock word of generated copy', rewrite: line.replace(/seamless(ly)? ?/, ''), difference: 'material', problems: [{ words: 'seamless', why: 'stock word' }] });
  } else if (/a minute only/.test(line)) {
    Object.assign(v, { rewrite: line.replace('a minute only', 'only a minute'), difference: 'material', problems: [{ words: 'a minute only', why: 'word order' }] });
  }
  process.stdout.write(JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: '', structured_output: v, total_cost_usd: 0.01, usage: { input_tokens: 900, output_tokens: 200 } }));
}
