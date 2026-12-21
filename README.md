# discovery-harness

A Claude Code plugin that helps people and AI assistants find your product's website and
cite it, and keeps what the site says true as the product changes, with as little work
from you as it can manage.

This version measures, adds the pages buyers are looking for, drafts mentions of your
product for the other sites AI assistants cite, watches your competitors, suggests
fixes to the pages you already have, writes about what changed in your app, and
drafts posts for your product's own social profiles. Once a week it tells you:

- **how Google sees the site**: which searches it shows up for, how often people click,
  and which pages Google has left out of its results, with Google's reason in plain words;
- **what AI assistants say**: when a buyer asks ChatGPT, Perplexity, Claude or Gemini a
  question your product answers, whether the answer names your product, whether it cites
  your site, which competitors it names instead, and which sites it cites;
- **what changed** since last week and since the first week it measured (the baseline),
  and whether anything needs you;
- **which pages are worth adding, if any**: at most three questions buyers ask that
  your site does not answer yet, each with its evidence. A question one of your pages
  could answer is suggested as an addition to that page, not as a new one, and a week
  with no suggestion is a good week, not a gap to fill;
- **where a mention would count**: up to three pages on other sites (forum threads,
  directories, review sites, "best tools" articles) that the assistants cite when they
  answer without naming your product;
- **what your competitors offer, and what changed**: how often the assistants name
  each one, what their own pages said when last read, and which of those lines no
  longer hold;
- **which pages are worth a fix**: up to three a week, among titles Google shows but
  people rarely click, pages no other page links to, pages that say what no longer
  holds or that nobody finds, and pages your product has outgrown;
- **what changed in your app**: each release with nothing written about it yet, and
  which of its changes a buyer would notice, read from the app's real code changes;
- **what to post on your social profiles**: for each page the site published or
  refreshed, a post for each network you use, and rarely one about a new rule worth
  telling your followers about.

You pick which pages to write. For each, it writes a brief (what the page must answer
and what it may say, every claim resting on a product fact or a dated source) and a
draft of the page's text, both on a branch for you to merge. For each place worth a
mention, it writes a draft for you to post under your own name: a forum reply, a
directory listing, or a short note to an article's author. It never publishes or posts
anything itself, and it never changes your existing pages: a fix to one leaves as a
brief for whoever builds your site. For each release of your app, it writes a
changelog entry from the real code changes, suggests updates to the pages that describe
what changed and, rarely, where a change answers a buyer question in depth, an article
about it with screenshots of the real app, each on a branch.

It works with any site, however you build it. It needs only a short product record
(what the product does, for whom, in which country), which it drafts from your
repository and you confirm.

## How you use it

You type one command, with nothing after it, in a Claude Code session at your site's
project:

```
/discovery-harness:weekly
```

**The first time**, it sets itself up. It asks you only what it cannot work out:

1. It drafts the **product record** from your README and docs (what the product does,
   what it doesn't, who buys it and in which country) and asks you to confirm it.
2. If your site is live, it walks you through connecting **Google Search Console**,
   Google's record of how your site appears in search. You make a "service account" (a
   robot user with a key file) in Google Cloud, once, in about ten minutes, and add it
   to your site in Search Console. Claude moves the key file into place without opening
   it. If the site is not live yet, it skips this and measures the AI answers alone,
   which still gives you a baseline of who the assistants name before you launch.
3. It asks you to paste your **AI assistants' API keys** into one file of your own. Each
   assistant you give a key to is checked; the others are left out.
4. It drafts about 25 **buyer questions** from your product facts, your customer
   descriptions and the searches your site already shows up for, in your buyers'
   language, and asks you to confirm them. These are asked again every week, so one week
   compares with the next. The assistants are told which country your buyers ask from,
   so a Czech question gets the answer a buyer in the Czech Republic would see.
5. It takes the **baseline**: twelve weeks of search history and every page's status in
   Google (once the site is live), and the first round of AI answers. It asks which competitors to watch,
   suggesting the ones the answers named.
6. It offers to run itself **every Thursday morning** as a scheduled task, and shows you
   the first report.

**Every later week**, it measures what is due, suggests the pages worth adding, writes
the week's report, and tells you the headline in a few lines. When you typed the command
yourself, it then asks which suggested pages to write: two new pages in four weeks at
most, and none at all is a fine answer. A scheduled run asks nothing: the suggestions
wait in the report until you next type the command.

For each page you choose:

- it writes the **brief**, checks it against its rules, and reads every outside source
  it cites;
- it writes the page's **text** from the brief, nothing more, and puts both on a branch,
  `discovery/page-<name>`, without touching your checkout;
- whoever builds your site turns the draft into the page in its design;
- once the page is live, the report tracks it: whether Google indexed it, the searches
  it was written for, and whether the assistants now name your product and cite it.

### Seeing the topics first

To see which pages and articles the plugin would consider for your site before it
drafts anything, type:

```
/discovery-harness:preview
```

It writes nothing, makes no branch, asks no AI assistant and needs no key, and it works
before the plugin is set up: where there is no product record or question set yet, it
drafts them in the conversation only. It lists each topic with the buyer question
behind it, whether it would be a new section of a page you have or a new page, the
research pieces that fit your product (a tutorial, a case study, a study, an analysis of
public cases, an explainer of a rule in your regions), what each would rest on, and
whether it would pass the bar below today. Before your site is live and the AI answers
are measured, every new page waits for that evidence, and the preview says so. It is a
map of possible topics, not a schedule.

### Few pages, each worth reading

Search engines and AI assistants pass over pages that say nothing new, and a site that
fills with them is worth less to everyone. So the plugin holds every new page to a bar,
and suggests nothing when nothing clears it:

- **A question buyers really ask.** A new page is suggested only where at least two
  assistants answer the question without naming your product, or its searches were
  shown 50 times in a week, and that held in two of the last four weeks, since
  assistants answer differently from one run to the next. Anything weaker is left
  alone.
- **Your existing pages first.** Before it suggests a new page, Claude reads your
  site's pages. Where one of them could hold the answer, it suggests adding a section
  to that page instead. The web searches the assistants ran to answer a question show
  what such a section should hold, and never make a page of their own. A new page's
  brief names the pages it considered and says why
  none of them could hold the answer, or it is refused.
- **More than what answers it now.** The brief names the pages the assistants and
  Google turn to today, read that day, and what each one lacks. It then says what a
  reader gets on your page and nowhere else: a worked example, a calculation from your
  product's own rules, a rule with its source. It holds at least five claims, at least
  two of them from outside sources about the reader's problem rather than about your
  product. A page that would only repeat what is out there, or a "10 tips" list, does
  not get past this.
- **A flat site.** Every new page goes straight into your site's one folder for
  articles (`/blog/<name>`, or the folder your site already uses), never deeper.
- **A ceiling, never a target.** Two new pages in four weeks at most, comparison pages
  and articles about your app included. And while a page the plugin added has moved
  nothing for eight weeks (not shown in Google once, and no assistant naming your
  product for its question), no new page is suggested: that page is reworked or
  retired first.
- **The draft says what the page is for.** A draft that leaves out what only your
  product can say, or what the page adds, is refused like one that states a number its
  brief does not hold.

### Mentions on other sites

AI assistants answer buying questions largely from what other sites say: forum threads,
directories, review sites and "best tools for…" articles. Each week, the run looks at
the pages the assistants cited when they answered one of your buyer questions without
naming your product, and picks the ones cited most, up to three a week. Before drafting
for a place, Claude reads the page and its rules; a place whose rules forbid a maker's
post is set aside for good. Then it writes:

- for a **forum or Q&A thread**, a reply that answers the question properly first, and
  names your product only at the end, after saying that you make it;
- for a **directory or review site**, the listing's fields, from your product record;
- for an **article that lists tools**, a short note to its author: what your product is
  and the facts that fit it to their list, again saying that you make it;
- for a **review site** that lists your product with few reviews, a short note you can
  send your own customers asking for an honest review. It offers nothing for one.

Every sentence rests on your product record or a page read that day, and the plugin
refuses a draft with a number, a rating or a quote that is not in one. It never writes a
review in anyone's name. You copy each draft, post it yourself, and tell the next run
where you posted it ("I posted the forum reply, here's the link") or that you dropped
it. From then on the report checks each week that your post is still up, and shows
whether the answers that cite that place now name your product. One site gets one
draft a month at most, so your name does not show up everywhere at once.

### Competitors and comparison pages

For each competitor you watch (three at most), the plugin keeps a **competitor
record** in your site's repository: what it is, what it offers and does not, its
prices and who it is for, each line in plain words with the page it came from and the
date that page was read. Claude writes it from the competitor's own pages, never from
an AI answer or from memory. Every week the run reads those pages again and tells you
which lines changed (a price moved) or are gone, and it names the products the
assistants mention that you don't watch yet.

Where buyers ask about a competitor, the run may suggest a **comparison page**:
"Wordbill vs Ledgerly", or "alternatives to Ledgerly", one in four weeks at most. Its brief is
a table of what a buyer weighs, with your side resting on your product record and the
competitor's side on a dated line of its record. The rules are strict:

- every competitor line on the page says when it was read ("Ledgerly's prices as its
  pricing page showed them on 17 December 2026");
- a line more than 90 days old must be read again first;
- at least one row shows where the competitor is ahead, because a one-sided table reads
  as an ad;
- no "best", "cheapest" or "the only" unless a sourced line says it. This follows what
  the EU and the FTC ask of comparative advertising: an objective comparison of
  features a buyer can check. The plugin checks the words; it is not legal advice.

When a competitor's page changes, the report says which comparison pages rest on it,
and the next run you type reads the page again, updates the record, and puts a
refreshed brief and draft on a branch, `discovery/refresh-<name>-<date>`, for you to
merge.

### Fixes to the pages you already have

New pages are not the only way to be found. Each week the run also looks at the pages
already on your site and suggests up to three fixes, strongest first:

- **a new title and description** for a page Google shows on its first page but that
  people rarely click. "Rarely" is measured against your own site's other first-page
  pages, never against an industry average. The new title holds the words of the
  search the page shows for most, and says nothing your product record or the page
  itself does not;
- **links** to add: to a page no other page links to, a link a page brief asked for
  that was never built, or between two pages that answer one reader's next question;
- **a refresh** of a page written from a brief, where a fact it rests on changed (a
  price, a feature), a source no longer says what it said, or its buyer question was
  retired: the brief and the page's text are written again from the product record as
  it stands;
- **retiring a page** that nobody has found for eight weeks, with a permanent redirect
  to the page that now answers its question, so any link to it keeps working;
- **an update to what a page says**, for any page of your site, whoever wrote it: where
  a feature it describes changed (an old limit, a removed option, a missing new
  format), where a new feature belongs on it, or where a buyer question belongs on it
  rather than on a new page. Each edit quotes the page's words as they read that day
  and says what replaces them, or what to add after them, each resting on your product
  record, a code change of your app or a dated source.

Each fix you choose becomes a short **tuning brief**, saying exactly what to change and
why, on a branch, `discovery/tune-<page>-<date>`, for whoever builds your site. The
plugin changes no page itself. A page is tuned once in eight weeks, so each change has
time to show; an update that keeps a page true does not wait. Once the change is live (the run sees the new title served, the links in
place, the redirect answering), the report sets the page's numbers in the four weeks
before against the four weeks after, and says "too early" until those weeks are in.

### What changed in your app

Your app changes every week, and a buyer only learns of it if your site says so. Each
week the run reads the app's own history (its commits, in git) since the last release
it wrote about:

- a **release** is a version tag such as `v1.4.0`; where the app has no tags, each week
  of commits is one. The first time, it writes about the newest release only, nothing
  older;
- for each release, Claude reads every change and picks those a buyer could see or
  use: a new feature, a changed limit or price, a fix to something buyers met. Changes
  to tests, dependencies, tooling or the code's inner structure never count. You
  confirm the picks;
- each release gets a **changelog entry**, at most eight lines, in your buyers' words,
  every line naming the code change it rests on. A number in it is one the change
  itself holds;
- the pages of your site that describe what changed get an **update** (above, "Fixes to
  the pages you already have"), so they keep saying what the app does;
- rarely, a change that answers one of your buyer questions in depth also gets an
  **article**: a page brief and a draft of its text, held to the same bar as any new
  page, with at least one screenshot of the real app showing the change at work. A
  change that answers no buyer question stays in the changelog. One article in four
  weeks at most, within the two new pages.

The screenshots come from a copy of your app running on your machine or on a staging
address, with demo data, never from the app your customers use. A Chrome, Edge or Brave
you already have takes them, without a window and in an empty profile made for the
run, so none of your own sign-ins or data show. Each screenshot is of the screen the
change touches, taken only from a checkout that holds the change, and Claude looks at
each before it goes on. The entry, or the article with its screenshots, waits on a
branch, `discovery/change-<release or page>-<date>`, for you to merge.

You can also tell it what you want in the same command's conversation: "change the
buyer questions", "watch Ledgerly too", "write the first suggested page", "compare us
with Ledgerly", "I posted the forum reply at …", "write the title fix", "write the changelog for 1.4",
"plan a tutorial on rush fees", or "the site is live now".

### Original research

The pages assistants and search engines cite most are the ones nobody else has:
first-hand material. Rarely, at most one piece in four weeks and within the two new
pages, the plugin makes one, in one of five kinds:

- a **tutorial**: one real task done with your product, step by step, every command
  run and its real output shown;
- a **case study**: your product applied to one sample, before and after, side by side;
- a **study**: a question near your product's subject answered by measuring, either an
  experiment (the same input through several AI models, settings or tools) or a survey
  of public pages (the same checks on each of several pages);
- an **analysis of real cases**: what happened in past cases, from public records alone
  (a regulator's decision, a court's ruling, an official report);
- a **regulatory explainer**: one new law, rule or guidance of the countries you sell
  in, built from its official text: its reference, when it was adopted and when it
  takes effect, whom it affects, each obligation with its article, each deadline with
  the date the text gives, and a line that it is not legal advice. Explainers have a
  ceiling of their own, one in four weeks, still within the two new pages.

Not every kind fits every product: an app that transforms nothing has no case study.
A kind is used only where a question clears its bar.

Each piece starts as a **research protocol**: the question, the method, the sample and
whose it is, every step, what is measured, and the limits (steps, minutes, and money
for the model calls the plugin makes). You approve it before anything runs, and a
change after your yes voids it. The run then does exactly that and keeps what each step
did: the command and its output, the files it made, each public page as it was that
day, each screenshot. A failed step is recorded, never retried quietly, and a study
reports every variant, the poor results too. The page may say nothing the run did not
record, and its branch, `discovery/research-<slug>`, carries what the run made so a
reader can reproduce it.

Running your product on a sample is a command you set once (the setting `samples`),
whatever your product is: a command-line tool, a script against a staging copy, or an
AI agent started without a screen. An analysis names organisations as their records do,
and never a whistleblower, a victim or a witness who has not made themselves public.
When the official text an explainer rests on changes, the weekly read of the watch
list notices, and the run proposes an update to the page. When your app changes the
files a published tutorial depends on, the run does the tutorial again and suggests an
update to the page where a step no longer works.

### News in your field

A new law, a regulator's decision, a new version of a tool your product rests on, or a
topic every buyer is suddenly asking about: each is a question your site could answer
first. The plugin keeps a **watch list**, the sources it reads every week: the
regulators and official journals of the countries you sell in, the release notes of
the tools and standards your product depends on, and a few news sites of your field.
Claude finds the sources and drafts the list; you confirm it, and it sits in your
repository at `discovery/watch.md`.

Where you sell is a setting, `regions` (Czechia and the EU, say, or `global`). The
first run reads it from where your buyers are and asks you to confirm. A law from
anywhere else is left out: a whistleblowing service sold only in Czechia hears about
Czech and EU rules, never Germany's.

Each week the run notes what each source published since last week. A new rule that
sets a date within 60 days goes to the top of the report, under "What needs you". For
each new item the run proposes one thing, or nothing: a page explaining a new rule from
its official text, an update to a page a change made wrong, a tutorial where a new tool
answers a question your buyers ask, or a new buyer question for you to approve. A page
explaining a rule is a regulatory explainer (above), from the rule's own text. News
sites are a signal only: no page ever cites them. Most weeks nothing comes of it, and
that is fine.

### Posts for your social profiles

A page only helps the people who find it. When a page the plugin wrote is live, or a
page it refreshed is live again, the run drafts a post about it for each social network
your product has a profile on: LinkedIn, X, Bluesky, Threads, Mastodon or Facebook.
Setup reads your profiles from the links on your site, and the first run asks you to
confirm them; a network you don't use gets nothing. Posts on a company profile rarely
move search rankings by themselves, but they bring readers to the page, and readers
are what earn it links and mentions over time.

Each post leads with one thing the page actually says, its finding, and links to the
page. It may say only what the page's brief says, so it can't claim more than the page
does, and it keeps to the network's length. Rarely, when the watch list turns up a new
rule or a decision worth acting on, the run drafts a post about it too. That post rests
on the official page and never on a news story, and there is at most one such item a
week.

There are three drafts a week at most, and that is a ceiling, not a target. You post
each draft yourself from your own profile, and tell the next run where you posted it
or that you dropped it. The plugin never signs in or posts anything.

If you use Buffer (a scheduler for social posts), you can skip the copying. Put your
Buffer API key in the key file, and the run asks you about each draft: send it to
Buffer, post it yourself, or drop it. A post you send lands in Buffer as a draft on the
matching profile, and goes out only when you schedule it there. Each week the run asks
Buffer which of them went out, and marks them posted. The plugin never creates or runs
an account, never schedules or publishes, and never replies to anyone.

### Text that reads as written in your language

AI models tend to write as if they were thinking in English and translating word for
word: a sentence comes out correct but stiff, with turns no native writer would use.
Readers notice, and so does anyone deciding whether a page is worth citing. So every
text the run drafts for your buyers (the buyer questions, a page, a mention, a fix, a
changelog entry, a post) is written in your buyers' language from the first word, never
drafted in English and translated after.

Before the first draft in a language, the run collects real passages from sites first
written in it about your field (a trade association, an authority, a publication of the
field) and reads them for how the field's own writers put things. These native examples
are kept in your repository, with each page's address and the date it was read.

Then each draft goes to a blind reader: every sentence on its own, to a fresh Claude
call that sees only that sentence and its paragraph, and none of the run, the brief or
the writer. The reader asks two questions: does this read as carried over from another
language, and does it read as written by an AI rather than a person? A sentence the
first reading flags is read twice more, and the majority decides. Each paragraph of
three sentences or more is also read whole, the same blind way, for its rhythm: does it
run flat, its sentences all of one length and one build, like a list set out in
sentences? The run rewrites only the sentences that fail and the paragraphs that read
as flat, and the reader checks them again. Nothing adds random variation to a text: a
paragraph is rewritten so it follows its thought, never just to look irregular. The reader is first tried on the native
examples themselves: a sentence a native writer wrote should pass, so where some fail,
the reader is too strict in that language and the run says so. A draft the reader could
not read (no Claude Code on the machine) still goes out, and the report says so.

The calls go through Claude Code on your machine, so on a Claude plan they count
toward the plan rather than costing extra; the tool prints what they would cost at API
prices. A page of a thousand words is about sixty sentences in fifteen paragraphs: a
read is one call for each sentence and each paragraph of three sentences or more, and
two more for each the first reading flags.

### A real person behind every page

Search engines and AI assistants don't penalize text for being written with AI. What
they reward is what a person brings to it: a named author who exists, first-hand
experience, and a page someone stands behind. And Google now treats a made-up author
as a sign of a page not to trust. So:

- **Every page names you, or whoever you choose, as its author.** The first time a page
  is due, Claude asks for a name, a role in a few words, a sentence or two about the
  author, and links to their own profiles, and writes them down as given. It never
  invents a name, a photo or a credential. Each brief asks whoever builds your site to
  show the byline, link it to a page about the author (and, where your site has none,
  says what that page holds), and add the tags search engines read for an article and
  its author.
- **Merging is your review.** Nothing goes out until you merge its branch, so a page
  shows "Published" on the day it goes live and "Last reviewed" on the day it, or its
  latest refresh, does. A page not reviewed for a year is offered for a refresh.
- **A note in your own words.** For each new page, Claude asks you for a few sentences
  of your own on the question: what you saw with customers, why the product works the
  way it does. You can skip it. What you write goes on the page word for word, under
  "From the author"; Claude never drafts or polishes it.

### What you do once

- **Once your site is live, a Google Cloud service account** with the Search Console API
  turned on, its key file, and its address added as a restricted user of your site's
  Search Console property. The weekly run gives you each step.
- **API keys** for the assistants you want checked: OpenAI (ChatGPT), Perplexity,
  Anthropic (Claude), Google AI Studio (Gemini). A week of 25 questions to all four
  costs roughly one to four US dollars, at each maker's prices.
- **For screenshots of your app**, a Chrome, Chromium, Edge or Brave on the machine,
  and a copy of the app with demo data that runs locally or on staging. Without them,
  the changelog is still written, and articles go without screenshots.
- **Who signs the pages**: a name, a role and a short bio, asked once.
- **Only if you want posts sent to Buffer**, your Buffer API key in the same key file.
- Nothing else.

### What a week's report shows

The report opens with three numbers, each against last week and the baseline:

| | This week | Last week | Baseline |
| --- | --- | --- | --- |
| Shown in Google | 1,812 (−6%) | 1,934 | 1,337 |
| Clicks from Google | 77 (same) | 77 | 51 |
| AI answers that name Wordbill | 12 of 23 | 11 of 24 | 9 of 24 |

(Wordbill is an invented product, invoicing for freelance translators, used in every
example here.)

Then:

- **What needs you**, if anything: a page Google dropped, a missing key, a failed answer,
  a draft waiting to be posted, a post a site removed.
  Most weeks it says "Nothing this week."
- **Searches**: the top searches, the biggest risers and fallers, new ones, and searches
  seen often but rarely clicked.
- **Pages**: the pages that bring clicks, and every page Google has not indexed, with why.
- **AI answers**: for each question and assistant, whether your product was named (and
  in what place among the products named) or your site cited; the competitors named
  instead; and the sites cited when you were not.
- **Pages worth adding**: the questions an existing page should answer, the questions
  worth a new page, why each matters, and what only your product can say about it; or
  that nothing passed the bar this week.
- **Pages added**: each page written from a brief, once live: in Google or not, its
  searches' numbers, and the AI answers about its question.
- **Mentions on other sites**: the places worth a mention this week, the drafts waiting
  for you to post, and each post you made: still up or not, and how many of this
  week's answers that cite it name your product.
- **Posts for your social profiles**: the drafts waiting for you to post, and those you
  posted or dropped in the last four weeks.
- **Competitors**: how often each is named this week, last week and at the baseline;
  the lines of their records their pages no longer hold; the products named that you
  don't watch; and each comparison page, with whether it needs a refresh.
- **Tuning**: the fixes worth making this week, and each fix written: whether it is
  live, and its page's views, clicks and click rate in the four weeks before against
  the four weeks after.
- **App changes**: the app's releases with no changelog entry yet, the entries and
  articles written, and whether each article's page is live.
- **News in your field**: what each source on the watch list published since last
  week, the date a new rule sets, and what the run made of each item.
- **What changed on the site** since last week, from its commits, so a rise or a fall
  can be set beside its cause.
- **How far to trust it**: Google's data lags two or three days, and AI answers vary
  from one asking to the next, so a change of one or two answers is noise.

The report never estimates a number. A number it could not get is shown as missing.

## How it works

The weekly run is one skill that calls the plugin's command-line tools, one for each
job. Each tool writes what it measured into the project's history, and the report reads
only the history.

```mermaid
flowchart TD
    run(["You type /discovery-harness:weekly"])
    due["history: what is due this week"]
    search["search-data: searches and clicks from Search Console"]
    index["index-status: each page's status in Google"]
    ai["ai-check: the buyer questions, asked to each assistant"]
    hist[("The history: one folder per week")]
    places["places: the pages cited instead, ranked"]
    mention["mention: a checked draft for each pick"]
    post(["You post the drafts you want"])
    report["report: this week against last week and the baseline"]
    you(["You read the headline and the report"])
    run --> due
    due --> search
    due --> index
    due --> ai
    search --> hist
    index --> hist
    ai --> hist
    hist --> report
    hist --> places
    places --> mention
    mention --> post
    report --> you
    style run fill:#d6336c,stroke:#a61e4d,color:#ffffff
    style you fill:#d6336c,stroke:#a61e4d,color:#ffffff
    style post fill:#d6336c,stroke:#a61e4d,color:#ffffff
```

The pink, rounded boxes are where you come in. Everything between is Claude running the
plugin's tools.

**Measuring Google.** The plugin reads Search Console through its API with the service
account's key: a week's searches, pages and daily totals, and, for each page in your
site's sitemap, Google's verdict on whether it is indexed. Search Console has no API for
its "Pages not indexed" report as a whole, so the plugin inspects each page instead.
Google's numbers for a week settle three days after it ends, which is why the run is
best on Thursdays. The plugin also reads Google's own status page for search
(status.search.google.com): when Google confirmed a core update, a spam update or an
issue with its search in the weeks the report compares, the report says so beside the
numbers, so a rise or fall it brought is not taken for something your site did.

**Asking the assistants.** Each question is sent as a buyer would type it, in their
language, with web search on, the buyer's country given to the search where the API
takes one, and no hint of your product, through each maker's API:

| Assistant | Asked through | How close to what a buyer sees |
| --- | --- | --- |
| ChatGPT | OpenAI's Responses API with its web search tool | Close. The app adds memory and personal settings. |
| Perplexity | The Sonar API | Very close: it is the product's own engine. |
| Claude | Anthropic's Messages API with its web search tool | Close to claude.ai with search on. |
| Gemini | The Gemini API grounded in Google Search | Close to the Gemini app. Not Google's AI Overviews. |

Google's AI Overviews and AI Mode, Microsoft Copilot and Meta AI have no official API,
so they are not asked. What Google's AI Overviews and AI Mode showed and sent of your
own pages comes from Search Console instead: the report shows, for each page, the
clicks and showings that came from them (already part of its numbers, never added on
top). In languages that change a name's ending, as Czech does ("ve
Wordbillu"), the name still counts with its new ending. Every answer is kept, so it can be scored again when you add a
competitor or another spelling of your product's name.

Once a week the run also checks that the crawlers behind ChatGPT, Claude, Perplexity,
Google and Bing may read your site: it reads your robots.txt the way those crawlers do,
and each page written from a brief as it is served before any JavaScript runs, since
some AI crawlers run none. It also reads the "Content-Signal" lines a robots.txt may
hold, which say whether your pages may be shown in search, used in AI answers or used
to train models: a "no" to search or to AI answers is flagged. And it checks that each
of those pages still carries what its brief asked for: its title, the article's
structured data (the tags that tell search engines who wrote it and when), and no
"canonical" tag pointing search engines at another page. A rebuild of the site can
drop these quietly; the weekly read catches it. The report lists what it found and
changes nothing. A crawler that only gathers text to train models is listed, never
flagged, and so is a "no" to training: that is your choice, and keeps you in AI search.

Once every four weeks the run also asks each assistant a few questions about your
product by name ("How much does Wordbill cost?", "Can Wordbill translate my .docx
files?"), and holds every claim in the answers to your product record. A wrong claim
made by two answers or more becomes a finding, with the fix that fits where it comes
from: a page of your site that says too little gets an update, another site's page that
says it wrong gets a correction note for you to send, and a claim no page carries is
listed, since the assistant learned it earlier. A claim about safety, legal standing,
fraud or a person is brought to you at once, and nothing is drafted for it. These
questions are never part of the weekly numbers.

**Where things are kept.**

- **In your site's repository**, committed: the settings file `discovery-harness.json`,
  the product record `discovery/product.md`, the question set `discovery/questions.md`,
  the page briefs `discovery/briefs/`, the competitor records
  `discovery/competitors/`, the tuning briefs `discovery/tuning/` and the changelog
  entries `discovery/changelog/`. They are decisions, so a change to any of them shows in the
  history of your repository. The plugin writes them; you never edit them by hand.
- **In your project folder, never committed**: the measurement history, in
  `.discovery-harness/history/`, one folder per week, and the mention drafts with where
  you posted each, in `.discovery-harness/mentions/`, the drafts of posts for your
  social profiles, in `.discovery-harness/posts/`, and the screenshots waiting for
  their branch, in `.discovery-harness/screenshots/`. They stay private, because search
  data and your outreach are your business's and many site repositories are public. It lives on this
  machine only: search data can be fetched again for 16 months, but past AI answers
  cannot.
- **In your home folder**: the keys, in `~/.cache/discovery-harness/<project>/`,
  readable by you alone. Claude never reads them.

## What comes next

The plan, in build order. Everything it publishes is left on a branch for you to merge;
every claim traces to a product fact or a cited source; it invents no statistics,
reviews or quotes; it writes no page without something only your product can say and
something the pages that answer the question now lack; it updates a page you have
before it adds one; and it sets a ceiling on how much it writes, never a target.

The parts come in the order they are expected to move the measurements most:

1. **Measure and report weekly.** Built.
2. **Pages that answer the questions** people search for and ask AI assistants. Built:
   the suggestions, the briefs, a draft of each page's text on a branch, and the
   tracking.
3. **Drafts of mentions on other sites** (directories, forums, review sites), aimed at the
   sites the assistants cite when they don't name your product. Built: the places, the
   checked drafts, and the tracking of what you posted. You post them; the plugin never
   does.
4. **Competitor watch**, and comparison pages where every claim carries its source and a
   date. Built: the competitor records, the weekly re-read of their pages, the
   comparison briefs and drafts, and their refresh.
5. **Tuning what is published**: titles that are seen but not clicked, links between
   pages, stale pages refreshed or retired. Built: the weekly evidence, the checked
   tuning briefs on a branch, and the before-and-after measurement of each fix.
6. **An article and a changelog entry for each notable app change**, written from the
   real code change, with real screenshots. Built: the releases read from the app's
   commits, the checked changelog entries, the articles with screenshots of a demo
   copy of the app, each on a branch, and their tracking.
7. **Original research**: a tutorial whose every step was run, a case study of your
   product on one sample before and after, a study that answers a question near your
   product's subject by an experiment or a survey of public pages, or an analysis of
   real past cases from public records, or a regulatory explainer from a law's official
   text, each shipped with what it ran or read. Built:
   the research protocol you approve before anything runs, the runs, the page and its
   branch, and the reruns of a tutorial after the app changes.
8. **News in your field**, in the regions you sell in: the regulators, official
   journals, the tools your product rests on and the field's news, read weekly. Built:
   the setting `regions`, the watch list Claude drafts and you confirm, the weekly
   read of what is new, and the urgent items in the report.
9. **Posts for your social profiles**: a post about each page the site published or
   refreshed, for each network you have a profile on, and rarely one about a watch-list
   item. Built: the setting `social`, the checked drafts and the tracking of what you
   posted. You post them; the plugin never does.

## Upgrading from 1.x

Version 2 writes fewer, deeper pages, and keeps the pages you have up to date before it
adds any. What changes for a project:

- **A new setting, `articlesRoute`**: the folder every new page goes in. The weekly run
  sets it up the first time it runs on version 2, from the folder your site's articles
  already use, else `/blog`. Until then `brief write` refuses a new page.
- **A page brief holds more** (`docs/settings.md` → "The page briefs"): "What answers it
  now", "What a reader gets here and not there" and "Why not a page the site has", at
  least five claims of which two rest on outside sources. Briefs written by 1.x stay as
  they are; a refresh writes one again in the new form.
- **The ceilings are counted over four weeks**: `maxPagesPerWeek` is now `maxNewPages`
  over `newPagesWeeks`, `maxComparisonsPerWeek` is `maxComparisons`, and
  `maxArticlesPerWeek` is `maxArticles`.
- **`gaps` prints `ceiling`, `bar` and `held`** in place of `cap`, and `gaps save` takes
  `"extend"` (an addition to a page the site has) and `"searches"`; a new page needs the
  evidence the bar asks for.
- **A new route rule**: a new page's route is directly in `articlesRoute`. Comparison
  pages go there too, not under a folder of their own.
- **An article about an app change answers a buyer question**: `changes save` takes
  `"question"` with each article, and `changes` prints `articlesLeft` in place of
  `articlesThisWeek`.
- **A new tuning kind, `update`**, with `"edits"`; `tune save --add` adds picks to the
  week's.
- **The history gains `<week>/gaps.json`**, the site's pages as `gaps` read them.

## Reference

### Install

From a Claude Code session:

```
/plugin marketplace add mkolesnac/discovery-harness
/plugin install discovery-harness@discovery-harness
```

The machine needs Node 24 or later and `git`, and, for screenshots of your app, a
Chrome, Chromium, Edge or Brave. The plugin has no runtime dependencies of its own.

### The commands Claude runs

You never type these; the weekly skill does. Each prints its usage with `--help`.

| Command | What it does |
| --- | --- |
| `discovery-harness doctor` | Checks the machine and the keys, says what is missing and what the run loses without it |
| `discovery-harness setup` | Works out the settings file and writes it |
| `discovery-harness config show` | Checks the settings and prints them resolved |
| `discovery-harness history` | Says what is due this week |
| `discovery-harness search-data` | Fetches searches, pages and daily totals from Search Console |
| `discovery-harness index-status` | Records each sitemap page's status in Google |
| `discovery-harness product` | Shows the product record, lists what a first draft is read from, writes it |
| `discovery-harness questions` | Shows what a question draft is made from, checks the set, writes it |
| `discovery-harness ai-check` | Asks the questions to every assistant with a key and scores the answers |
| `discovery-harness rescore` | Scores the stored answers again after the competitors or names change |
| `discovery-harness gaps` | Gathers the evidence for pages worth adding; saves the week's suggestions |
| `discovery-harness brief` | Writes a page brief, lists the briefs and their pages, puts a draft on a branch |
| `discovery-harness brief-check` | Checks a brief against the rules, or a page's text against its brief |
| `discovery-harness places` | Ranks the pages on other sites cited where the product is not named; saves the week's picks; sets a place aside |
| `discovery-harness mention` | Writes a checked draft for another site, lists and shows the drafts, records where one was posted, checks posts are still up |
| `discovery-harness posts` | Lists what a post for your social profiles could be about; writes a checked draft; lists and shows the drafts; records where one was posted |
| `discovery-harness competitors` | Shows and writes the competitor records, re-reads the pages they rest on, lists the products named that nobody watches |
| `discovery-harness tune` | Finds the pages worth a fix and why; saves the week's picks; writes a checked tuning brief and puts it on a branch; checks whether each fix is live |
| `discovery-harness changes` | Lists the app's releases with nothing written about them yet and their changes; saves the week's picks; writes a checked changelog entry; takes screenshots of the running app for an article; puts an entry or an article on a branch |
| `discovery-harness research` | Gathers the evidence for original research; writes a checked research protocol; records your approval before anything runs; runs the approved protocol and keeps what each step did; puts a piece on a branch; runs a published tutorial again |
| `discovery-harness watch` | Shows what a watch list is drafted from; writes a checked list; reads what each source published since last week and marks the items that set a date soon; saves what the run made of each |
| `discovery-harness native-check` | Has a draft read sentence by sentence, and paragraph by paragraph for its rhythm, by a blind native reader; checks the native examples of a language, and prints a page's prose to quote them from; tries the reader on them |
| `discovery-harness report` | Writes the week's report |
| `discovery-harness docs path <name>` | The path of one of the plugin's docs |

### Settings, files and defaults

[`plugins/discovery-harness/docs/settings.md`](plugins/discovery-harness/docs/settings.md)
describes every key of the settings file, the question set's form, a page brief's
(comparison pages and articles about an app change included), a mention draft's, a
competitor record's, a tuning brief's, a changelog entry's, a research protocol's, the watch list's, a social post draft's and the native examples' forms and rules, every file of the history, the secrets, the plugin's defaults (the models asked, the caps, the report's
lists), and what a project's own files may rely on. The weekly run's steps are in
[`plugins/discovery-harness/docs/weekly.md`](plugins/discovery-harness/docs/weekly.md).

### Versions

`plugin.json` carries no version: every commit is one. A GitHub workflow tags each push to
`main` whose tests pass, with the middle number moving every time and the first number
moving only when a push breaks something a project may rely on. A project pins a tag
with `ref` in the plugin's marketplace source in its `.claude/settings.json`:

```json
{
  "extraKnownMarketplaces": {
    "discovery-harness": {
      "source": { "source": "github", "repo": "mkolesnac/discovery-harness", "ref": "1.0.0" }
    }
  },
  "enabledPlugins": { "discovery-harness@discovery-harness": true }
}
```

### Develop

```sh
cd plugins/discovery-harness
npm ci
npm test
```

The tests need no network and no keys. Every tool runs against an invented Wordbill
project and recorded, invented responses from Search Console, the site and the four
assistants (`plugins/discovery-harness/tests/fixtures/wordbill/`). To try your copy in a
real project:

```sh
claude --plugin-dir <path to your clone>/plugins/discovery-harness
```

`CLAUDE.md` holds the rules for changing the plugin.

### License

MIT (`LICENSE`).
