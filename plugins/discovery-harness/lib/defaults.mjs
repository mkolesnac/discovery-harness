/**
 * The plugin's defaults: everything that is the same for every project and so is no
 * setting. docs/settings.md → „The plugin's defaults" names each one
 * (lib/settingsDoc.test.mjs fails otherwise).
 */

/** The AI assistants the AI check can ask, each through its maker's API. */
export const ASSISTANTS = {
  chatgpt: {
    label: 'ChatGPT',
    key: 'OPENAI_API_KEY',
    model: 'gpt-5.5',
    api: 'the OpenAI Responses API with its web search tool',
  },
  perplexity: {
    label: 'Perplexity',
    key: 'PERPLEXITY_API_KEY',
    model: 'sonar',
    api: 'the Perplexity Sonar API',
  },
  claude: {
    label: 'Claude',
    key: 'ANTHROPIC_API_KEY',
    model: 'claude-sonnet-5-5',
    api: 'the Anthropic Messages API with its web search tool',
  },
  gemini: {
    label: 'Gemini',
    key: 'GEMINI_API_KEY',
    model: 'gemini-3.5-flash',
    api: 'the Gemini API grounded in Google Search',
  },
};

/**
 * The schedulers a post draft the owner approved can be handed to, as a draft there
 * (`scheduler` in the settings; "none" hands nothing over). Each takes the owner's own
 * API key from the key file. Buffer's API as its reference gave it on 2026-12-21.
 */
export const SCHEDULERS = {
  buffer: {
    label: 'Buffer',
    key: 'BUFFER_API_KEY',
    api: 'the Buffer API, which saves each post you approve as a draft in Buffer',
    where: 'developers.buffer.com → Get API Key',
  },
};

/**
 * The crawlers whose access to the site `index-status` checks in its robots.txt, each
 * token as its maker's own page gave it on 2026-12-21: `search` crawlers build the
 * index AI answers draw from, `user` fetchers load a page when a person asks an
 * assistant, `training` crawlers gather text to train models (only listed: barring
 * them is the owner's choice and leaves the site in AI search).
 */
export const CRAWLERS = [
  { token: 'OAI-SearchBot', kind: 'search', maker: 'OpenAI' },
  { token: 'ChatGPT-User', kind: 'user', maker: 'OpenAI' },
  { token: 'GPTBot', kind: 'training', maker: 'OpenAI' },
  { token: 'Claude-SearchBot', kind: 'search', maker: 'Anthropic' },
  { token: 'Claude-User', kind: 'user', maker: 'Anthropic' },
  { token: 'ClaudeBot', kind: 'training', maker: 'Anthropic' },
  { token: 'PerplexityBot', kind: 'search', maker: 'Perplexity' },
  { token: 'Perplexity-User', kind: 'user', maker: 'Perplexity' },
  { token: 'Googlebot', kind: 'search', maker: 'Google' },
  { token: 'Google-Extended', kind: 'training', maker: 'Google' },
  { token: 'Bingbot', kind: 'search', maker: 'Microsoft' },
  { token: 'CCBot', kind: 'training', maker: 'Common Crawl' },
];

/**
 * The kinds a buyer question can be. Only `brand` and `fact` name the product. A `fact`
 * question asks about one of the product record's facts (a price, what it does, what it
 * never does); `ai-check` asks it every `factWeeks` weeks, and `facts` checks what the
 * answers claim against the record. Fact answers stay out of the weekly scores.
 */
export const QUESTION_KINDS = ['problem', 'category', 'alternative', 'comparison', 'brand', 'fact'];

/**
 * What a claim in a fact answer is, against the product record: `correct`, `outdated`
 * (true once, no longer), `wrong` (never true, a false yes included), `missing` (the
 * answer says it could not find a fact the record states) or `confused` (it describes
 * another company or product of a similar name).
 */
export const FACT_VERDICTS = ['correct', 'outdated', 'wrong', 'missing', 'confused'];

/** The kinds of mention draft (part 3); a `correction` asks another site to put right what it says wrongly of the product. */
export const MENTION_KINDS = ['listing', 'reply', 'pitch', 'review-request', 'correction'];

/**
 * Well-known platforms, by the kind of place they are: `thread` (forums and Q&A sites:
 * a reply), `listing` (directories and review sites: a listing), `never` (no draft:
 * encyclopedias' conflict-of-interest rules, video and social posts). A site not
 * listed is `unknown` until the run reads it. A subdomain counts as its platform.
 */
export const PLATFORMS = {
  thread: ['reddit.com', 'quora.com', 'stackexchange.com', 'stackoverflow.com', 'news.ycombinator.com', 'indiehackers.com'],
  listing: ['g2.com', 'capterra.com', 'getapp.com', 'softwareadvice.com', 'trustradius.com', 'trustpilot.com', 'producthunt.com', 'alternativeto.net', 'saashub.com', 'sourceforge.net'],
  never: ['wikipedia.org', 'wikidata.org', 'youtube.com', 'linkedin.com', 'x.com', 'twitter.com', 'facebook.com', 'instagram.com', 'tiktok.com'],
};

/** The sections of a competitor record (part 4), in order. */
export const COMPETITOR_SECTIONS = ['What it is', 'What it offers', 'What it does not offer', 'Prices', 'Who it is for'];

/** The kinds of comparison page: one against one ("Wordbill vs Ledgerly"), or "alternatives to Ledgerly". */
export const COMPARISON_KINDS = ['vs', 'alternatives'];

/**
 * The kinds of fix a tuning brief holds (part 5): a new title and description, links
 * between pages, a page retired with a redirect, a page refreshed from its brief, and
 * an update to what a page says (wording that no longer holds, or a new section).
 */
export const TUNING_KINDS = ['title', 'links', 'retire', 'refresh', 'update'];

/**
 * The kinds of original research (part 7): a tutorial whose every step was run, a case
 * study of the product on one sample before and after, a study that answers a question
 * near the product's subject by an experiment or a survey of public pages, with its
 * variants named first, an analysis of real past cases from public records, and a
 * regulatory explainer of one law, rule or guidance from its official text.
 */
export const RESEARCH_KINDS = ['tutorial', 'case', 'study', 'analysis', 'explainer'];

/**
 * The public records an analysis of real cases rests on: a regulator's decision, a
 * court's ruling, an official report (a government's, a parliament's, a public body's),
 * or the organisation's own public statement.
 */
export const RECORD_KINDS = ['regulator', 'court', 'official', 'organisation'];

/**
 * Whose a research piece's sample is: the owner's own, one made for the piece (and
 * labelled as a sample on the page), or a third party's, shown with their permission.
 */
export const SAMPLE_KINDS = ['own', 'made', 'permission'];

/** The member states of the European Union (ISO 3166-1; Greece is GR): a product sold in one is under EU law too. */
export const EU_MEMBERS = ['AT', 'BE', 'BG', 'CY', 'CZ', 'DE', 'DK', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR', 'HU', 'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PL', 'PT', 'RO', 'SE', 'SI', 'SK'];

/**
 * The kinds of source the watch list holds: a regulator's own news or decisions, an
 * official journal (where laws and rules are published), the releases of a tool or a
 * standard the product rests on, and news of the product's field (a signal, never a
 * source a page cites).
 */
export const WATCH_KINDS = ['regulator', 'journal', 'releases', 'news'];

/**
 * What the weekly run made of a new item on the watch list: a regulatory explainer, a
 * tutorial (a buyer question it answers), an update to a page the site has, a buyer
 * question to propose to the owner, or nothing.
 */
export const WATCH_VERDICTS = ['explainer', 'tutorial', 'update', 'question', 'none'];

/** The kinds of social post draft: about an article of the site, or about an item of the watch list. */
export const POST_KINDS = ['article', 'news'];

/**
 * The social networks a post can be drafted for, each with the longest post it takes
 * (characters, as Buffer's guide gave them on 2026-12-20) and what a link counts as
 * there (null: its own length). X's is the free tier's. Mastodon's is the default; a
 * server may take more.
 */
export const SOCIAL_NETWORKS = {
  linkedin: { name: 'LinkedIn', maxChars: 3000, linkChars: 24, profile: /^https:\/\/(www\.)?linkedin\.com\/(company|showcase)\/[A-Za-z0-9_.%-]+\/?$/ },
  x: { name: 'X', maxChars: 280, linkChars: 23, profile: /^https:\/\/(www\.)?(x|twitter)\.com\/[A-Za-z0-9_]{1,15}\/?$/ },
  bluesky: { name: 'Bluesky', maxChars: 300, linkChars: null, profile: /^https:\/\/bsky\.app\/profile\/[A-Za-z0-9.:-]+\/?$/ },
  threads: { name: 'Threads', maxChars: 500, linkChars: null, profile: /^https:\/\/(www\.)?threads\.(net|com)\/@[A-Za-z0-9_.]+\/?$/ },
  mastodon: { name: 'Mastodon', maxChars: 500, linkChars: 23, profile: /^https:\/\/[a-z0-9.-]+\.[a-z]{2,}\/@[A-Za-z0-9_]+\/?$/ },
  facebook: { name: 'Facebook', maxChars: 5000, linkChars: null, profile: /^https:\/\/(www\.)?facebook\.com\/[A-Za-z0-9.-]{5,}\/?$/ },
};

export const DEFAULTS = {
  /** Where setup puts the question set, relative to the project root. */
  questionsPath: 'discovery/questions.md',
  /** Where setup puts the product record. */
  productPath: 'discovery/product.md',
  /** Where the page briefs go, relative to the project root (part 2). */
  briefsPath: 'discovery/briefs',
  /** Where a draft of a page's text goes on its branch. */
  draftsPath: 'discovery/drafts',
  /**
   * New pages briefed at most over `newPagesWeeks` ISO weeks (this one and those before
   * it), comparisons and articles about an app change included. A ceiling, never a target.
   */
  maxNewPages: 2,
  newPagesWeeks: 4,
  /** A page written from a brief and not reviewed (written or refreshed) in this many days is suggested for a refresh. */
  pageReviewMaxDays: 365,
  /** The author's own note on a page ("From the author") takes at most this many characters. */
  authorNoteMaxChars: 1200,
  /** Pages the report suggests adding at most in a week; none where none passes the bar. */
  pageCandidates: 3,
  /** Claims a page's answer holds at least, and of them, at least this many rest on an outside source. */
  briefMinClaims: 5,
  briefMinSourced: 2,
  /** A new page is suggested only where at least this many assistants answer its question without naming the product… */
  candidateMinAssistants: 2,
  /** …or its searches were shown at least this many times in the newest search week. */
  candidateMinImpressions: 50,
  /**
   * Answers vary from run to run, so a new page's bar must also have held in at least
   * `gapWeeks` of the last `gapWindowWeeks` ISO weeks (this one included). The same
   * window counts how often an assistant's own search came back (`gaps` → searchesRun).
   */
  gapWeeks: 2,
  gapWindowWeeks: 4,
  /** The fact questions are asked once in this many ISO weeks: what an assistant gets wrong changes slowly. */
  factWeeks: 4,
  /** A wrong claim is a finding once this many answers repeat it (assistants, or the same one in other fact weeks); fewer is only listed. */
  factRepeat: 2,
  /** Weeks a page may be live with nothing moved before the report flags it. */
  pageQuietWeeks: 8,
  /** How many questions a set may hold. */
  questionCount: { min: 5, max: 40 },
  /** Complete ISO weeks of search data the first run fetches, so the first report has a trend. */
  backfillWeeks: 12,
  /** A page whose served HTML holds fewer words than this before JavaScript runs counts as written by JavaScript. */
  rawMinWords: 50,
  /** The first day Search Console holds numbers for Google's AI answers (AI Overviews and AI Mode); a week ending before it is not asked. */
  generativeAiSince: '2026-05-18',
  /** Days after a week ends before its search data counts as final. */
  searchLagDays: 3,
  /** Rows Search Console returns per call (its maximum). */
  searchRowLimit: 25000,
  /** Pages the index check inspects at most in one run (Google allows 2,000 a day per property). */
  indexMaxPages: 500,
  /** Answers the AI check asks for in one ISO week at most, over every assistant. */
  maxAnswersPerWeek: 200,
  /** Searches the AI assistants may run for one answer, where the API takes a limit. */
  maxSearchesPerAnswer: 5,
  /**
   * Languages that change a name's ending ("ve Wordbillu", "Wordbillem"): in these, a
   * name followed by up to four more letters still counts as the name.
   */
  inflectingLanguages: ['cs', 'sk', 'pl', 'sl', 'hr', 'sr', 'bs', 'ru', 'uk', 'be', 'bg', 'lt', 'lv', 'et', 'fi', 'hu', 'tr'],
  /** Where mention drafts and the places skipped go, under the state folder (part 3; never in git). */
  mentionsPath: 'mentions',
  /** Mention drafts written in one ISO week at most. */
  maxMentionsPerWeek: 3,
  /** Days before another draft for the same site. */
  mentionSiteDays: 30,
  /** Weeks of AI answers the places are ranked from. */
  placesWeeks: 4,
  /** Places `places` lists at most. */
  placesListed: 20,
  /** The longest a draft's text may be, in characters, per kind (a listing's fields are the site's to limit). */
  mentionMaxChars: { reply: 1500, pitch: 1200, 'review-request': 900, correction: 1200 },
  /** Where social post drafts go, under the state folder (never in git). */
  postsPath: 'posts',
  /** Social post drafts written in one ISO week at most, over every network: a ceiling, never a target. */
  maxPostsPerWeek: 3,
  /** Watch-list items the news posts of one ISO week are about, at most. */
  maxNewsPostsPerWeek: 1,
  /** Weeks after a page was written or refreshed in which `posts due` offers a post about it. */
  postArticleWeeks: 8,
  /** Hashtags a post holds at most. */
  postMaxHashtags: 3,
  /** Where the competitor records go, relative to the project root (part 4; tracked). */
  competitorsPath: 'discovery/competitors',
  /** Competitors with a record at most. */
  maxCompetitorRecords: 3,
  /** Days a competitor line may be old on a comparison page. */
  competitorLineMaxDays: 90,
  /** Comparison pages at most over `newPagesWeeks` weeks, counted within `maxNewPages`. */
  maxComparisons: 1,
  /** Rows a comparison holds at least. */
  comparisonMinRows: 3,
  /** Where the tuning briefs go, relative to the project root (part 5; tracked). */
  tuningPath: 'discovery/tuning',
  /** Tuning briefs written in one ISO week at most, of every kind. */
  maxTuningPerWeek: 3,
  /**
   * Two of the site's pages split one search (`tune`'s `split` signal) where, over the
   * last `splitWeeks` search weeks, the search was shown at least `splitMinImpressions`
   * times on the site's pages, two pages each took at least `splitMinShare` of those
   * showings, the page Google showed most changed at least `splitMinFlips` times from
   * week to week, and the two were not both in Google's top `splitBothTop` places.
   */
  splitWeeks: 8,
  splitMinImpressions: 100,
  splitMinShare: 0.1,
  splitMinFlips: 2,
  splitBothTop: 5,
  /** Weeks before a page tuned once may be tuned again, so a change can be judged first. */
  tuneRepeatWeeks: 8,
  /** Search weeks a title is judged over, and a change compared over: this many before it went live and after. */
  tuneWeeks: 4,
  /** A page shown fewer times than this over `tuneWeeks` gets no title suggestion: too few to judge. */
  tuneMinImpressions: 100,
  /** A page whose average place is past this gets no title suggestion: a title cannot win clicks below the first page. */
  tuneMaxPosition: 10,
  /** A page clicked at less than this share of its peers' click rate (the site's other pages at places 1 to `tuneMaxPosition`) is seen but not clicked. */
  tuneClickShare: 0.5,
  /** The longest a suggested title and description may be, in characters: about what Google shows. */
  titleMaxChars: 60,
  descriptionMaxChars: 160,
  /** Links one tuning brief adds at most. */
  maxLinksPerBrief: 5,
  /** Edits one update to a page holds at most. */
  maxEditsPerUpdate: 5,
  /** A change of fewer clicks than this between the weeks before and after a fix is noise. */
  tuneNoiseClicks: 10,
  /** Where the changelog entries go, relative to the project root (part 6; tracked). */
  changelogPath: 'discovery/changelog',
  /** Articles about an app change at most over `newPagesWeeks` weeks, counted within `maxNewPages`. */
  maxArticles: 1,
  /** Changes one changelog entry holds at most: those a buyer notices most. */
  maxChangesPerEntry: 8,
  /** With no version tags and no entry yet, the first entry covers this many ended weeks of commits; nothing older is written about. */
  changeStartWeeks: 4,
  /** Commits `changes` lists of one release at most, the newest. */
  changeMaxCommits: 60,
  /** Characters of one commit's diff `changes` shows at most. */
  changeDiffChars: 4000,
  /** Where screenshots wait before they go on a branch, under the state folder (never in git). */
  screenshotsPath: 'screenshots',
  /** Screenshots one article shows at most. */
  maxScreenshots: 6,
  /** The window a screenshot is taken in, in CSS pixels, and at what density. */
  screenshotSize: { width: 1280, height: 800, scale: 2 },
  /** Seconds the browser may take to start, and a page to load or show an element. */
  browserTimeoutSeconds: 30,
  /** Where the research protocols go, relative to the project root (part 7; tracked). */
  researchPath: 'discovery/research',
  /** Research pieces begun at most over `newPagesWeeks` weeks, counted within `maxNewPages`. A ceiling, never a target. */
  maxResearch: 1,
  /** Regulatory explainers begun at most over `newPagesWeeks` weeks, counted within `maxNewPages` (not within `maxResearch`). A ceiling, never a target. */
  maxExplainers: 1,
  /** Steps one protocol holds at most, of every kind, public pages read included. */
  researchMaxSteps: 80,
  /** Public pages one protocol reads at most (its read steps): a survey's pages, an analysis's records. */
  researchMaxReads: 60,
  /** The most a protocol may run: steps that run something, minutes each, and dollars of model calls the plugin makes itself. */
  researchLimits: { steps: 20, minutes: 30, usd: 10 },
  /** Where a research piece's runs go, under the state folder (never in git): its attempts, their output and their screenshots. */
  researchRunsPath: 'research',
  /** Characters of a step's output (stdout and stderr each) the run log keeps, the end of it. */
  researchOutputChars: 4000,
  /** The most a research piece's branch carries of what its steps made (the files to reproduce it), in bytes; past it, the largest files stay out and the branch says so. */
  researchFilesMaxBytes: 5 * 1024 * 1024,
  /** Tokens a model asked by a research step may answer with at most. */
  researchMaxTokens: 16000,
  /**
   * What the plugin pays for a model a research step asks, in US dollars per million
   * tokens, by assistant: the default model's prices, read on the day named. A model
   * other than the default, or an assistant with none here, needs
   * DISCOVERY_HARNESS_PRICE_<ASSISTANT>="<input>,<output>"; with no price known the step
   * does not run, since its cost could not be counted.
   */
  modelPrices: {
    chatgpt: { model: 'gpt-5.5', input: 5, output: 30, read: '2026-12-20' },
    claude: { model: 'claude-sonnet-5-5', input: 2, output: 10, read: '2026-12-20' },
    gemini: { model: 'gemini-3.5-flash', input: 1.5, output: 9, read: '2026-12-20' },
  },
  /** Where the watch list goes, relative to the project root (tracked): the sources the weekly run reads for news of the field. */
  watchPath: 'discovery/watch.md',
  /** Sources the watch list holds at most. */
  watchMaxSources: 25,
  /** Where what the watch list's sources showed before is kept, under the state folder (never in git). */
  watchStatePath: 'watch',
  /** Addresses kept per source as seen, newest first. */
  watchSeenKeep: 500,
  /** New items one source gives a week at most; past it, the oldest wait for no one and the report says how many. */
  watchItemsPerSource: 20,
  /** Pages of new items from a regulator or an official journal `watch check` reads a week at most, for the dates they set. */
  watchItemReads: 10,
  /** An item from a regulator or an official journal that sets a date this many days ahead or fewer is urgent. */
  watchUrgentDays: 60,
  /** Where the native examples go, relative to the project root (tracked): `<language>.md`, passages from pages first written in it. */
  nativeExamplesPath: 'discovery/native',
  /** Where the native reader's calibration is kept, under the state folder (never in git). */
  nativeStatePath: 'native',
  /**
   * The blind native reader (`native-check`): the model it reads with, the runs a flagged
   * line gets (a majority decides), the most calls one read may send, how many run at once,
   * the seconds one call may take, the native sentences it is calibrated on, and what the
   * examples file holds at least (passages, sites, characters a passage).
   */
  nativeCheck: { model: 'claude-opus-5-5', runs: 3, maxRequests: 300, concurrency: 8, timeoutSeconds: 180, calibrationLines: 20, rhythmMinSentences: 3, calibrationParagraphs: 8, minPassages: 12, minSites: 3, minChars: 40 },
  /** Seconds one API call may take. */
  requestTimeoutSeconds: 120,
  /** The report's lists. */
  report: {
    topSearches: 15,
    movers: 8,
    /** A search seen at least this often in a week, clicked at most this share of the time, is "seen but rarely clicked". */
    rarelyClicked: { minImpressions: 50, maxClickRate: 0.01 },
    /** A change of this many answers or fewer is noise. */
    noiseAnswers: 2,
    topCitedSites: 10,
  },
};

/** The price of a model a research step asks: { input, output } in dollars per million tokens, or null where none is known. */
export function priceOf(name, model, env = process.env) {
  const set = env[`DISCOVERY_HARNESS_PRICE_${name.toUpperCase()}`];
  if (set && set.trim()) {
    const [input, output] = set.split(',').map((x) => Number(x.trim()));
    return Number.isFinite(input) && Number.isFinite(output) && input >= 0 && output >= 0 ? { input, output } : null;
  }
  const known = DEFAULTS.modelPrices[name];
  return known && known.model === model ? { input: known.input, output: known.output } : null;
}

/** The model an assistant is asked with: the default, or DISCOVERY_HARNESS_MODEL_<NAME> where set. */
export function modelOf(name, env = process.env) {
  const override = env[`DISCOVERY_HARNESS_MODEL_${name.toUpperCase()}`];
  return override && override.trim() ? override.trim() : ASSISTANTS[name].model;
}
