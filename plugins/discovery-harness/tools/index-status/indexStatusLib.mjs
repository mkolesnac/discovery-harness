/**
 * The pure half of `discovery-harness index-status`: the sitemaps a site names, the
 * pages they list, and Google's index states in plain words.
 */

export { defaultSitemaps, parseSitemap, sitemapsFromRobots } from '../../lib/sitePages.mjs';

/**
 * Google's coverage states, as the report says them. A state Google adds later is
 * shown as Google words it.
 */
export const PLAIN = {
  'Submitted and indexed': 'in Google',
  'Indexed, not submitted in sitemap': 'in Google, though the sitemap does not list it',
  'Crawled - currently not indexed': 'Google read it and chose not to show it yet',
  'Discovered - currently not indexed': 'Google knows it exists but has not read it yet',
  'URL is unknown to Google': 'Google has never seen it',
  'Duplicate without user-selected canonical': 'Google treats it as a copy of another page',
  'Duplicate, Google chose different canonical than user': 'Google shows another page in its place',
  'Alternate page with proper canonical tag': 'a variant that points to the main page, as intended',
  'Excluded by ‘noindex’ tag': "the page asks not to be shown (a 'noindex' tag)",
  "Excluded by 'noindex' tag": "the page asks not to be shown (a 'noindex' tag)",
  'Blocked by robots.txt': 'robots.txt keeps Google out',
  'Not found (404)': 'the page answers "not found"',
  'Soft 404': 'Google reads it as an empty or missing page',
  'Page with redirect': 'it redirects to another page',
  'Server error (5xx)': 'the server failed when Google came',
  'Redirect error': 'its redirect is broken',
};

export function plainState(coverageState) {
  if (!coverageState) return 'Google gave no status';
  return PLAIN[coverageState] ?? coverageState;
}

/** A page counts as indexed when Google's verdict passes. */
export const isIndexed = (p) => p.verdict === 'PASS';

/** index.json for one week. */
export function indexRecord({ week, takenAt, property, sitemaps, pages, errors, capped }) {
  return {
    week,
    takenAt,
    property,
    sitemaps,
    capped,
    counts: { pages: pages.length, indexed: pages.filter(isIndexed).length, notIndexed: pages.filter((p) => !isIndexed(p)).length },
    pages: pages.map((p) => ({ ...p, plain: plainState(p.coverageState) })).sort((a, b) => a.url.localeCompare(b.url)),
    errors,
  };
}
