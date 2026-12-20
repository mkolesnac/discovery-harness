/**
 * The pure half of a research run (part 7): a sample command filled in, a step's output
 * kept to its end, the cost a command reports, the page a model's answer holds, what a
 * model call may cost at worst, and the checks a page's screenshot measures.
 */

/** A value quoted for the shell the run's commands go through (sh, or cmd on Windows). */
export function shellQuote(v, platform = process.platform) {
  const s = String(v ?? '');
  if (platform === 'win32') return `"${s.replace(/"/g, '""')}"`;
  return `'${s.replace(/'/g, `'\\''`)}'`;
}

/** A sample command with `{input}` and `{out}` filled in, each quoted. */
export function fillSample(command, { input, out }, platform = process.platform) {
  return command.replaceAll('{input}', shellQuote(input ?? '', platform)).replaceAll('{out}', shellQuote(out, platform));
}

/** The last `max` characters of a step's output, and whether any were left out. */
export function tail(text, max) {
  const t = String(text ?? '');
  return t.length <= max ? { text: t, cut: false } : { text: t.slice(-max), cut: true };
}

/** The cost a command reports on a line of its own (`cost-usd: 0.42`), the last such line; null for none. */
export function reportedCost(output) {
  const all = [...String(output ?? '').matchAll(/^\s*cost-usd:\s*(\d+(?:\.\d+)?)\s*$/gim)];
  return all.length ? Number(all.at(-1)[1]) : null;
}

/**
 * The file a model's answer is saved as: for an .html name, the first ```html block
 * where the answer holds one, else the answer from `<!DOCTYPE` or `<html` on, else the
 * whole answer; for any other name, the whole answer.
 */
export function answerFile(text, name) {
  const t = String(text ?? '');
  if (!/\.html?$/i.test(name || '')) return t;
  const block = /```html\s*\n([\s\S]*?)```/i.exec(t);
  if (block) return block[1];
  const at = t.search(/<!doctype html|<html[\s>]/i);
  return at >= 0 ? t.slice(at) : t;
}

/** Dollars from tokens used and a price per million: rounded to a hundredth of a cent. */
export function costOf(usage, price) {
  return Math.round(((usage.input * price.input + usage.output * price.output) / 1e6) * 10000) / 10000;
}

/**
 * The most one call may cost: its prompt, counted generously (a token for every three
 * characters), and an answer as long as the cap allows.
 */
export function worstCost(prompt, maxTokens, price) {
  return costOf({ input: Math.ceil(String(prompt ?? '').length / 3) + 50, output: maxTokens }, price);
}

/**
 * What a screenshot measures of the page it shows, in the page: whether it declares
 * its language and has a title, its main headings, and the basic accessibility checks
 * a page can run on itself. Returns an object.
 */
export const PAGE_CHECKS = `(() => { /* discovery-harness page checks */
  const q = (s) => [...document.querySelectorAll(s)];
  const labelled = (e) => (e.id && document.querySelector('label[for="' + CSS.escape(e.id) + '"]')) || e.closest('label') || e.getAttribute('aria-label') || e.getAttribute('aria-labelledby') || e.getAttribute('title');
  return {
    language: document.documentElement.getAttribute('lang') || null,
    title: document.title || null,
    h1: q('h1').length,
    images: q('img').length,
    imagesWithoutAlt: q('img').filter((i) => !i.hasAttribute('alt')).length,
    fields: q('input:not([type=hidden]), select, textarea').length,
    fieldsWithoutLabel: q('input:not([type=hidden]), select, textarea').filter((e) => !labelled(e)).length,
    linksWithoutText: q('a').filter((a) => !(a.textContent.trim() || a.getAttribute('aria-label') || a.querySelector('img[alt]:not([alt=""])'))).length,
    textCharacters: (document.body?.innerText || '').length,
  };
})()`;

/**
 * The run's step ids, in order, that a failed step stops: in a tutorial or a case study
 * every step after it; in a study the later steps of its variant; in an analysis only
 * the screenshot of the record that failed, since each record stands alone.
 */
export function stoppedBy(protocol, failed) {
  const steps = protocol.steps || [];
  const at = steps.findIndex((s) => s.id === failed.id);
  const after = steps.slice(at + 1);
  if (protocol.kind === 'analysis') return after.filter((s) => s.shoot?.step === failed.id).map((s) => s.id);
  if (protocol.kind !== 'study') return after.map((s) => s.id);
  return after.filter((s) => s.variant === failed.variant || s.shoot?.step === failed.id).map((s) => s.id);
}
