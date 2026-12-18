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

export const DEFAULTS = {
  /** Where setup puts the question set, relative to the project root. */
  questionsPath: 'discovery/questions.md',
  /** Where setup puts the product record. */
  productPath: 'discovery/product.md',
  /** Where the page briefs go, relative to the project root (part 2). */
  briefsPath: 'discovery/briefs',
  /** Where a draft of a page's text goes on its branch. */
  draftsPath: 'discovery/drafts',
  /** Briefs written in one ISO week at most. */
  maxPagesPerWeek: 2,
  /** Pages the report suggests adding each week. */
  pageCandidates: 3,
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
