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

/** The kinds a buyer question can be. Only `brand` names the product. */
export const QUESTION_KINDS = ['problem', 'category', 'alternative', 'comparison', 'brand'];

/** The kinds of mention draft (part 3). */
export const MENTION_KINDS = ['listing', 'reply', 'pitch', 'review-request'];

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
 * study of the product on one sample before and after, and a study that answers a
 * question near the product's subject by an experiment with variants named first.
 */
export const RESEARCH_KINDS = ['tutorial', 'case', 'study'];

/**
 * Whose a research piece's sample is: the owner's own, one made for the piece (and
 * labelled as a sample on the page), or a third party's, shown with their permission.
 */
export const SAMPLE_KINDS = ['own', 'made', 'permission'];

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
  /** Pages the report suggests adding at most in a week; none where none passes the bar. */
  pageCandidates: 3,
  /** Claims a page's answer holds at least, and of them, at least this many rest on an outside source. */
  briefMinClaims: 5,
  briefMinSourced: 2,
  /** A new page is suggested only where at least this many assistants answer its question without naming the product… */
  candidateMinAssistants: 2,
  /** …or its searches were shown at least this many times in the newest search week. */
  candidateMinImpressions: 50,
  /** Weeks a page may be live with nothing moved before the report flags it. */
  pageQuietWeeks: 8,
  /** How many questions a set may hold. */
  questionCount: { min: 5, max: 40 },
  /** Complete ISO weeks of search data the first run fetches, so the first report has a trend. */
  backfillWeeks: 12,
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
  mentionMaxChars: { reply: 1500, pitch: 1200, 'review-request': 900 },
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
  /** Steps one protocol holds at most, of every kind. */
  researchMaxSteps: 30,
  /** The most a protocol may run: steps that run something, minutes each, and dollars of model calls the plugin makes itself. */
  researchLimits: { steps: 20, minutes: 30, usd: 10 },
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

/** The model an assistant is asked with: the default, or DISCOVERY_HARNESS_MODEL_<NAME> where set. */
export function modelOf(name, env = process.env) {
  const override = env[`DISCOVERY_HARNESS_MODEL_${name.toUpperCase()}`];
  return override && override.trim() ? override.trim() : ASSISTANTS[name].model;
}
