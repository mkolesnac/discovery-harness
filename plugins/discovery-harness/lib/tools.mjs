/**
 * The dispatcher's tool table: one row per `discovery-harness <name>` command that runs
 * a program shipped in the plugin. A new tool is one new row, its folder under tools/,
 * and its name in docs/settings.md → „What a project may rely on".
 *
 *   name     the command name
 *   run      'node' — `node <path> [args]` with the dispatcher's own Node
 *   path     the program, relative to the plugin root
 *   summary  one line for `discovery-harness help`
 *
 * The program runs in the caller's working directory with the caller's arguments and
 * stdio; DISCOVERY_HARNESS_PLUGIN_ROOT is set to the plugin root. Its exit code is the
 * dispatcher's.
 */
export const TOOLS = [
  {
    name: 'history',
    run: 'node',
    path: 'tools/history/history.mjs',
    summary: 'what is due this week (search weeks, index status, AI check, report), which week is the baseline, which weeks are missing',
  },
  {
    name: 'search-data',
    run: 'node',
    path: 'tools/search-data/search-data.mjs',
    summary: "fetch a week's searches, pages and days from Search Console into the history; list the properties the service account sees",
  },
  {
    name: 'index-status',
    run: 'node',
    path: 'tools/index-status/index-status.mjs',
    summary: "read the site's live sitemap and record each page's index status in Google, with Google's reason",
  },
  {
    name: 'product',
    run: 'node',
    path: 'tools/product/product.mjs',
    summary: "the product record (what the product does, for whom, in which market): show it, list what a first draft is read from, write it",
  },
  {
    name: 'questions',
    run: 'node',
    path: 'tools/questions/questions.mjs',
    summary: 'the question set: what a draft is made from (the product record, its buyers, the searches), check it, write it with stable ids',
  },
  {
    name: 'ai-check',
    run: 'node',
    path: 'tools/ai-check/ai-check.mjs',
    summary: 'ask every question to every assistant with a key; record the answers, whether the product is named or cited, the competitors named and the sites cited',
  },
  {
    name: 'rescore',
    run: 'node',
    path: 'tools/rescore/rescore.mjs',
    summary: 'score the stored answers again after the product\'s aliases or the competitors changed',
  },
  {
    name: 'gaps',
    run: 'node',
    path: 'tools/gaps/gaps.mjs',
    summary: "the buyer questions the site does not answer yet, with their evidence (AI answers, searches, the site's pages); save the week's page candidates",
  },
  {
    name: 'brief',
    run: 'node',
    path: 'tools/brief/brief.mjs',
    summary: "write a page brief from what the run drafted, list the briefs and whether each page is live, put a brief and its draft text on a branch",
  },
  {
    name: 'brief-check',
    run: 'node',
    path: 'tools/brief-check/brief-check.mjs',
    summary: 'check a brief against the publishing rules (every claim on a fact or a dated source, nothing invented, something only the product can say), or a page against its brief',
  },
  {
    name: 'places',
    run: 'node',
    path: 'tools/places/places.mjs',
    summary: 'the pages on other sites that AI assistants cite where the product is not named, ranked; save the week\'s picks; set a place aside',
  },
  {
    name: 'facts',
    run: 'node',
    path: 'tools/facts/facts.mjs',
    summary: 'what the AI assistants claim about the product when asked about it by name: the fact answers to judge against the product record, and the checked verdicts saved with their findings and routes',
  },
  {
    name: 'mention',
    run: 'node',
    path: 'tools/mention/mention.mjs',
    summary: 'write a checked draft of a mention for another site, list and show the drafts, record where the owner posted one, check that posts are still up',
  },
  {
    name: 'posts',
    run: 'node',
    path: 'tools/posts/posts.mjs',
    summary: "drafts of posts for the product's own social profiles, about each page the site published and, rarely, a watch-list item: what is due, a checked draft, list and show the drafts, record where the owner posted one",
  },
  {
    name: 'competitors',
    run: 'node',
    path: 'tools/competitors/competitors.mjs',
    summary: 'the competitor records (every line with its page and the date it was read): show, write, re-read their pages weekly, and list the products the answers name that nobody watches',
  },
  {
    name: 'tune',
    run: 'node',
    path: 'tools/tune/tune.mjs',
    summary: 'fixes to the pages already on the site (titles seen but not clicked, links between pages, stale pages refreshed or retired): the evidence, the week\'s picks, checked tuning briefs on a branch, and whether each fix is live',
  },
  {
    name: 'changes',
    run: 'node',
    path: 'tools/changes/changes.mjs',
    summary: "the app's releases with no changelog entry yet, from its real commits; save the week's picks; write a checked entry; take screenshots of the running app for an article; put an entry or an article on a branch",
  },
  {
    name: 'research',
    run: 'node',
    path: 'tools/research/research.mjs',
    summary: 'original research (a tutorial whose steps were run, a case study before and after, a study with variants named first): the evidence, a checked protocol, and the owner\'s approval before anything runs',
  },
  {
    name: 'watch',
    run: 'node',
    path: 'tools/watch/watch.mjs',
    summary: "the watch list (the regulators, official journals, release feeds and news of the product's field, in its regions): what a draft is made from, a checked list, what each source published since the last run and which items set a date soon",
  },
  {
    name: 'native-check',
    run: 'node',
    path: 'tools/native-check/native-check.mjs',
    summary: "a blind native reader for a draft: each line read alone, by a fresh model call, for whether it was carried over from another language or reads as written by a model; the native examples of the buyers' language, and the reader's calibration on them",
  },
  {
    name: 'preview',
    run: 'node',
    path: 'tools/preview/preview.mjs',
    summary: 'a dry run, writing nothing: what the choice of pages is judged from (the product record, the questions and their evidence, the site\'s pages, the ceiling) and what a new page waits on now',
  },
  {
    name: 'report',
    run: 'node',
    path: 'tools/report/report.mjs',
    summary: "write the week's report from the history, against last week and the baseline",
  },
];
