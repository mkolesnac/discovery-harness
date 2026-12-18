/**
 * The pure half of `discovery-harness mention check`: what a fetched post says of
 * itself.
 */

/** Strips a page's markup to its words. */
const textOf = (html) => (html || '').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ');

/**
 * One check of a posted mention: { status, up, namesProduct, error? }. A post is up when
 * its address answers 200; it still names the product when one of `names` is in its text.
 */
export function pageCheck(res, names, error = null) {
  if (!res) return { status: null, up: false, namesProduct: false, error };
  const up = res.status === 200;
  const text = textOf(res.text).toLowerCase();
  return { status: res.status, up, namesProduct: up && names.some((n) => n && text.includes(n.toLowerCase())) };
}
