# The settings, the question set, the history and the secrets

A project gives discovery-harness one small **settings file**, `discovery-harness.json`
at the project root, a **product record** and a **question set**, all written by the
plugin's commands and kept in the site's repository. What the plugin measures goes into the **history**, under
the main tree's `.discovery-harness/` folder, which git ignores. The owner's **secrets**
(the AI assistants' keys and the Search Console key file) live outside every repository.
Everything else is one of the plugin's **defaults**, listed below.

discovery-harness stands alone: it reads no other plugin and needs none. It works with
any site, however it is built: it reads the site's pages, its source folder and its
public address, and leaves what it writes (briefs and drafts of new pages, comparison
pages included) on a branch for whoever builds the site. What it knows of each watched
competitor is a **competitor record** in the site's repository, every line resting on a
public page and the date it was read. A fix to a page already on the site (a title, a
link, a page refreshed or retired) leaves as a **tuning brief** on a branch, for whoever
builds the site. When the product's app changes in a way a buyer would notice, a
**changelog entry** is written from its real commits, and an article about the change
is a page brief with screenshots of the real app; both leave on a branch. Drafts of
mentions on other sites stay outside git, for the owner to post: the plugin never posts
anything. The sources it reads each week for news of the product's field (regulators,
official journals, the releases of the tools it rests on, the field's news), in the
regions the product is sold in, are the **watch list**, kept in the site's repository.
Drafts of posts for the product's own social profiles, about the pages the site
published and, rarely, an item of the watch list, stay outside git for the owner to
post, like the mention drafts.

## The settings file

```json
{
  "version": 1,
  "productRecord": "discovery/product.md",
  "siteRoot": "site",
  "siteUrl": "https://wordbill.example",
  "articlesRoute": "/blog",
  "appRoot": "app",
  "appUrl": "http://localhost:5173",
  "searchConsole": { "property": "sc-domain:wordbill.example" },
  "product": { "name": "Wordbill", "aliases": ["WordBill"], "domains": ["wordbill.example"] },
  "language": "en",
  "market": "US",
  "social": [{ "network": "linkedin", "profile": "https://www.linkedin.com/company/wordbill" }],
  "assistants": ["chatgpt", "perplexity", "claude", "gemini"],
  "questions": "discovery/questions.md",
  "competitors": [{ "name": "Ledgerly", "domain": "ledgerly.example" }]
}
```

- **Writing it.** `discovery-harness setup --dry-run --json` works out every key from
  what it can read and lists what it could not settle; `setup --yes` writes the file,
  with `--set <key>=<value>` for each answer the owner gave. Nobody edits it by hand: a
  correction is an answer to the weekly skill's question, and setup writes the file
  again, keeping what was answered before.
- **Checking it.** Every command checks the file against
  `schema/discovery-harness.schema.json` before it uses it, and names a wrong key by its
  path (`searchConsole.property`). A missing file is exit 3 everywhere.
- **Adding a key** is done in four places: the schema, its detection in `lib/setup.mjs`,
  this doc (`lib/settingsDoc.test.mjs` fails without its heading) and the fixture
  `tests/fixtures/wordbill/project/discovery-harness.json`, which sets every key. A key
  is added only for what setup can detect or must ask and what differs between
  projects; anything else is a default.

### `version`

Always `1`.

### `productRecord`

The product record (below, „The product record"), relative to the project root.
**Setup:** kept from the file, else `discovery/product.md` (`productPath`). **Read by:**
`setup` (the product's name and its buyers' market), `questions sources`, `brief write`
and `brief-check` (the sections a claim rests on).

### `siteRoot`

The folder that holds the site's source, relative to the project root, or `null`.
**Setup:** the one folder, three levels deep at most, that holds a web framework's or a
site generator's config file (Astro, Next.js, SvelteKit, Nuxt, Gatsby, Docusaurus,
Eleventy, Hugo, Jekyll); asked where there are several; `null` where there is none, or
given with `--set siteRoot=…`. **Read by:** `report`, which lists the commits under it
since the start of last week, and `gaps`, which reads its pages before the site is live.
**When null:** the report leaves that section out.

### `siteUrl`

The site's public address, with its scheme and no path, or `null` while the site has
none. **Setup:** from the Search Console property (`sc-domain:wordbill.example` gives
`https://wordbill.example`); `null` where there is no property, until the owner says the
site is live (`--set siteUrl=…`). **Read by:** `index-status` (robots.txt and the
sitemaps), and the scoring of AI answers through `product.domains`. **When null:** no
search data and no index status are taken; the AI check and the report run as ever.

### `articlesRoute`

The site's one folder for articles and guides, as a path: `/blog`, `/guides`, or `/`
for the top level. Every new page the plugin briefs, comparison pages and articles about
an app change included, goes directly in it, one level deep (`/blog/<slug>`), so the
site stays flat. **Setup:** the folder of that kind (blog, articles, guides, resources,
learn, posts, insights, help, knowledge) that holds most of the site's pages, read from
`siteRoot` or the live sitemap; `/blog` where none does, with a note; or given with
`--set articlesRoute=…`. **Read by:** `brief write` and `gaps save` (a new page's route).
**When missing** (a settings file written before version 2): `brief write` and
`gaps save` refuse a new page until setup writes the file again.

### `appRoot`

The folder that holds the app's own source (the product, as against its site), relative
to the project root, or `null`: `.` where the app and the site share one repository, a
folder beside it (`../wordbill-app`) where the app has its own. **Setup:** the one
folder, two levels deep at most and outside `siteRoot`, that holds an app's build file
(`package.json`, `go.mod`, `Cargo.toml`, `pyproject.toml`, `Gemfile`, `pubspec.yaml`,
`build.gradle`, `Package.swift`, an Xcode project and the like); asked where there are
several; `null` where there is none, or given with `--set appRoot=…`. **Read by:**
`changes` (the releases and their commits, under this folder alone, less `siteRoot` and
the plugin's own records where they sit inside it), and `brief write`, `brief-check`
and `changes shoot` (the commits an article's claims and screenshots rest on). **When
null:** no changelog entry and no article about an app change; `history` says „no app
source set".

### `appUrl`

Where a copy of the app with demo data runs for screenshots, with its scheme and no
path: on this machine (`http://localhost:5173`) or a staging address. Never the
production app, whose screens show customers' data: an address on one of
`product.domains` is refused unless a label of it says it is no production copy
(`staging.`, `dev.`, `-preview`, `qa.`, `sandbox.`, `demo.`), and localhost, `.test`,
`.localhost` and private network addresses are always taken. **Setup:** kept from the
file, else `null`, or given with `--set appUrl=…`; a production address is left
unsettled, with why. **Read by:** `changes shoot`. **When null:** the weekly run asks for
it the first time an article needs screenshots.

### `samples`

The commands that run the product on a sample, for original research (part 7): a list
of `{"name", "command"}`. A protocol's sample step names one, and gives it an input;
the run fills in `{input}` (that input, quoted) and `{out}` (the folder the command
writes what it made into, quoted), and runs it from the project root. A command that
reports its cost on a line of its own (`cost-usd: 0.42`) has it recorded. They are the
owner's: whatever the product is, the command is how it runs on one sample, without a
screen (a command-line tool, a script against a staging copy, an AI agent started
headless). The assistants' keys are kept from it. **Setup:** kept from the file, else
`[]`; `--set sample.<name>=<command>` adds or replaces one, `--set sample.<name>=`
removes it. **Read by:** `research protocol` (a sample step names one of them) and
`research run`. **When empty:** no protocol has a sample step; tutorials, studies and
case studies with no sample command still run.

### `searchConsole.property`

The Search Console property, `sc-domain:<domain>` or a URL prefix ending in `/`, or
`null` while the site is not in Search Console. **Setup:** the one property the service
account sees; asked where it sees several; `null` where the key file is not in place or
the account sees none. **Read by:** `search-data` and `index-status`, which do nothing
while it is `null`.

### `product.name`

The product's name. **Setup:** the product record's title, `# What <product> does …`.
**Read by:** the AI check's scoring, the question check (only a brand or fact question
names it) and the report.

### `product.aliases`

Other spellings of the product's name that count as a mention, such as `WordBill`. The
match ignores case already. **Setup:** kept from the file; the weekly skill adds one
where the answers spell the product another way.

### `product.domains`

The domains that are the product's own: its site, its app. A cited source on one of
them, or a subdomain of one, cites the product, and an answer that names one names the
product. **Setup:** the site's domain where `siteUrl` is set, plus any kept from the file;
`--set domains=…` adds the app's.

### `language`

The language the buyers ask in, ISO 639-1 (`en`, `cs`). The question set is written in
it, and in a language that changes a name's ending (`inflectingLanguages`, below) a name
with another ending still counts as the name. **Setup:** the language the site's source
declares (`<html lang>` in its first page file that sets one), else the live homepage's;
asked where neither says.

### `market`

The country the buyers ask from, ISO 3166-1 (`US`, `CZ`), or `null`. The AI check gives
it to each assistant's web search where the API takes one (ChatGPT, Perplexity, Claude;
Gemini's does not), so the answers draw on that country's sites. **Setup:** the product
record's buyers' `Market:` lines, where they all name one (`uk` reads as `GB`); asked
where they name several; `null` where none does.

### `regions`

The jurisdictions the product is sold in, whose laws, regulators and official journals
the watch list follows: country codes (ISO 3166-1, `CZ`, `US`), `EU` for the European
Union, or `global` alone where no region limits it. A regulator or a journal on the watch
list belongs to one of them, and a source from elsewhere is left out of the weekly read:
a whistleblowing service sold only in Czechia follows Czech and EU law, never Germany's.
**Setup:** the countries of the product record's buyers' `Market:` lines and `market`,
with `EU` added where one is a member state; the weekly run confirms them with the owner
on the first run. Asked where nothing names a country. `--set regions=CZ,EU` or
`--set regions=global`. **Read by:** `watch`. **When unset** (a file written before the
key existed): `watch write` refuses a list until setup sets it.

### `social`

The product's own profiles on social networks, which post drafts are written for: a
list of `{ "network", "profile" }`, one per network, where `network` is `linkedin`, `x`,
`bluesky`, `threads`, `mastodon` or `facebook` and `profile` the profile's address
(`https://www.linkedin.com/company/wordbill`). An empty list says the owner posts on
none. **Setup:** the profiles the site's source links to (its footer, say), one per
network where it links to exactly one, never a Mastodon server's (any address could be
one); the weekly run confirms them with the owner. Not asked by setup where the site
links to none: the weekly run asks once, the first time a post would be due.
`--set social=linkedin=https://www.linkedin.com/company/wordbill;x=https://x.com/wordbill`,
or `--set social=` for none. **Read by:** `posts`. **When unset:** `posts due` says
that nobody asked yet, and `posts write` refuses a draft.

### `scheduler`

Where a post draft the owner approved goes: `"none"` (the owner copies each post to
their profile) or `"buffer"`, which saves it in the owner's Buffer account as a draft,
on the channel whose address is the settings' profile for its network. Buffer publishes
nothing until the owner schedules it there; the plugin never schedules, publishes,
deletes or replies. Its key is `BUFFER_API_KEY` in the key file (below, „The
secrets"). **Setup:** `"buffer"` where that key is set and the file names no scheduler
yet, else `"none"`; the owner's choice once made stays. `--set scheduler=buffer` or
`--set scheduler=none`. **Read by:** `posts`. **When unset** (a file written before the
key existed): `"none"`.

### `author.name`

The real person every new page names: the owner, or whoever reads each page before its
branch is merged. Given by the owner, never made up: no invented name, photo or
credential, since search engines treat a made-up author as a sign of a page not to
trust. The five `author` keys come together. **Setup:** never detected; `--set
author.name=…` (and the four below), or `--set author=` to remove the author; the weekly
run asks the owner once, the first time a brief is due. **Read by:** `brief write`,
which puts the author in every brief („Author and dates"). **When unset:** `brief write`
refuses a brief.

### `author.role`

Who the author is to the reader, in a few words: "founder of Wordbill, a freelance
translator for twelve years". `--set author.role=…`.

### `author.bio`

A sentence or two about the author, in their own words: the plugin never drafts or
polishes it. `--set author.bio=…`.

### `author.links`

The addresses of the author's own profiles elsewhere (`https://`), which tell readers
and search engines that the author is a real person; may be empty. `--set
author.links=https://a.example,https://b.example`.

### `author.page`

The site's page about the author (`/about`), or `null` while the site has none: each
brief then asks whoever builds the site to make one. `--set author.page=/about`, or
`--set author.page=` for none yet.

### `assistants`

The assistants the AI check asks: `chatgpt`, `perplexity`, `claude`, `gemini`.
**Setup:** those with a key set. An assistant listed here without a key is left out of
the week and named in the report.

### `questions`

The question set's path, relative to the project root. **Setup:** kept from the file,
else `discovery/questions.md`.

### `competitors`

The products counted beside this one: `name`, and `domain` where the product has a
site of its own. **Setup:** kept from the file; the weekly skill asks the owner which to
watch from the products the first answers name, and `rescore` counts them in the answers
already stored. **Read by:** the AI check's scoring, `competitors write` (a record is
written only for a competitor listed here), `gaps` and the report.

## The product record

The product record says what the product does and for whom: the buyer questions and the
page briefs rest on it alone. It is kept at `productRecord`, drafted by the weekly run
from the repository (its README, its manifest, its docs), confirmed by the owner, and
written by `discovery-harness product write` alone:

```markdown
# What Wordbill does — the product, as discovery-harness reads it

Confirmed 2026-12-18. …

## In one paragraph
## What it does
## What it never does
## Who buys it
### The freelance translator
Works alone for six to twelve agencies and bills per source word.

- Market: us.
```

The product's name is read from the title; the buyers' country from the `Market:`
lines; every section goes to the question draft, and a brief's `[fact: …]` names one of
them. `product write` refuses a record with no name, a paragraph too short to draft
from, nothing it does, or a buyer without a two-letter market.

## The question set

A Markdown file at `questions`, written by `discovery-harness questions write` alone:

```markdown
# Buyer questions for Wordbill

Version 2, confirmed 2026-12-18.

| Id | Kind | Question |
| --- | --- | --- |
| q01 | category | What's the best invoicing software for freelance translators? |
| q02 | problem | How do I invoice a translation agency per word with a minimum fee? |

Retired: q03.
```

- **Kinds:** `problem`, `category`, `alternative`, `comparison`, `brand`, `fact`. Only a
  `brand` or a `fact` question names the product (its name, an alias or its domain); any
  other that did would tell the assistant the answer.
- **Fact questions** ask an assistant about the product by name, so that what it says
  can be held to the product record: what it costs, what it does, and what it never
  does („Can Wordbill translate my .docx files?"). They are asked once in `factWeeks`
  weeks, and never scored: the weekly numbers, the gaps and the report's question table
  leave them out. `discovery-harness facts` reads their answers.
- **Ids** stay with their question for good. A dropped question's id is listed as
  retired and never given to another.
- **The version** moves whenever the set changes. The AI check records the version each
  week was asked with, and the report compares weeks of one version.
- **Size:** `questionCount` (below).

## The page briefs

A page brief says what a new page must answer and what it may say (part 2). It is kept
at `discovery/briefs/<slug>.md`, written by `discovery-harness brief write` alone:

```markdown
# How do I invoice a translation agency per word with a minimum fee?

Brief for a new page of Wordbill's site, written 2026-12-17. Language: en.

- Question: q02
- Also answers: q05
- Buyer: The freelance translator
- Route: /blog/per-word-minimum-fee

## Searches it should win
- how to invoice a translation agency — 137 a week, Google shows https://wordbill.example/ at 11.2
## What answers it now
- https://translatorsforum.example/t/minimum-fees read 2026-12-17. It lacks: a worked job where the words come to less than the minimum.
## What the answer says
1. Multiply the source word count by the client's per-word rate. [fact: In one paragraph]
2. Agencies expect the word count on the invoice. [source: https://translatorsforum.example/t/minimum-fees, read 2026-12-17]
## What a reader gets here and not there
- A worked job: the words times the rate come to less than the minimum fee, so the invoice bills the minimum and still shows the count. [fact: What it does]
## What only Wordbill can say
- Wordbill applies each client's per-word rate and minimum fee. [fact: What it does]
## Why not a page the site has
- /blog/invoice-per-word: it explains per-word rates for any job; a worked minimum-fee case would bury its own answer.
## What the page must not say
- It does not translate anything. [fact: What the product never does]
## Links
- To: /features/word-counts
- From: /blog/invoice-per-word
## Words for the title and description
- Title: …
- Description: …
## Author and dates
- Author: Mara Lind
- Role: founder of Wordbill, a freelance translator for twelve years
- Bio: Mara translated legal and technical texts from German for twelve years and built Wordbill to bill her own agencies per source word.
- Author page: /about
- Profiles: https://mara-lind.example
- Byline: the page shows the author's name and role, linked to the author page.
- Published: the day this page goes live.
- Last reviewed: the day this page, or its latest refresh, goes live (merging its branch is the author's review).
- Structured data: an Article (schema.org) with the title above as its headline, …
## From the author
The first agency that paid me a minimum fee asked why the invoice still showed 140 words. Now every invoice I send shows both.
```

„Author and dates" comes from the `author` setting, never from the JSON: the byline,
the author page (or, while the site has none, what whoever builds the site makes: a
page with the author's name, role, bio and profiles and the pages they wrote), the two
dates and the search engines' tags (an Article whose author is a Person). The plugin
writes none of the site's markup; whoever builds the site adds them from the brief.
Merging the page's branch is the author's review: „Published" is the day the page goes
live, „Last reviewed" the day it or its latest refresh does, and `tune` offers a page
for a refresh once its brief was neither written nor refreshed in `pageReviewMaxDays`
days. „From the author" is the author's own first-hand note, only where they gave one:
asked of them in their words, kept as given, never drafted or polished, and a refresh
keeps it unless a new one is given. The page carries it word for word, and a number in
it is theirs to state.

`brief write` takes it as JSON: `"question"`, `"questionId"`, `"alsoAnswers"` (other
questions of the set the page answers), `"buyer"`, `"route"`, `"searches"`, `"ranksNow"`
(`[{"url", "read", "lacks"}]`), `"claims"`, `"adds"` (claims), `"unique"`,
`"considered"` (`[{"route", "why"}]`), `"mustNot"`, `"links"`, `"title"`,
`"description"`, `"authorNote"` (the author's own note, where they gave one), and for
a comparison `"compare"`, for an article `"change"`.

The rules `brief write` and `brief-check` hold every brief to (`lib/brief.mjs`):

- every claim rests on a section of the product record (`[fact: …]`, a heading or the
  start of one) or on an outside source with the date it was read (`[source: …, read …]`);
- a number in a claim that rests on a fact is in that fact; a rating or a quote rests on
  an outside source, never a fact; `brief-check --fetch` also has each source answer
  and hold its claims' numbers;
- "What only <product> can say" holds at least one claim, resting on a fact: without
  it there is no page;
- **substance**: the page says `briefMinClaims` things at least (its claims, with a
  comparison's rows and an article's changes), `briefMinSourced` of its claims rest on
  outside sources, so it says more about the reader's problem than about the product;
  „What answers it now" names each page the assistants cite and Google shows for the
  question, read that day, and what it lacks; „What a reader gets here and not there"
  holds at least one claim (a worked example, a calculation from the product's rules, a
  rule with its source);
- the questions it answers are of the set;
- **a real author**: the `author` setting names one (`brief write` refuses a brief while
  it names nobody), and the author's note, where there is one, is at most
  `authorNoteMaxChars` characters of their own words, with no heading and no basis.

`brief write` holds a new page, every brief but a refresh, to more:

- **a flat site**: its route is directly in `articlesRoute` (`/blog/<slug>`), one level,
  nothing deeper;
- **the site's own pages first**: its route is no page the site has (that page takes an
  update, „The tuning briefs"), and „Why not a page the site has" names the pages
  closest to the question and why none can hold the answer, each a page this week's
  `gaps` (or `tune`) read; a site with its homepage alone names none;
- **earn the next page**: no page added from a brief has moved nothing (below, `refresh`
  and `retire` in „The tuning briefs") without being refreshed, tuned or retired in the
  last `pageQuietWeeks` weeks;
- **a ceiling, never a target**: at most `maxNewPages` new briefs over the last
  `newPagesWeeks` ISO weeks, comparisons and articles included. A refresh is no new page.

`brief-check --page` holds a page's text to its brief: every number, rating and quote on
the page is in one of the brief's claims or the author's note, the note is on the page
word for word, and the page says what only the product can
say and what it adds (at least half of each such line's words of five letters or more).
A page goes live when an index take lists `siteUrl` + `Route`; the report then tracks it
under "Pages added". Briefs written before version 2 have no „What answers it now",
„What a reader gets here and not there" or „Why not a page the site has"; a refresh
writes them in.

### Comparison pages

A comparison page (part 4) is a page brief with one more section, „How it compares with
<competitor>", between „What only …" and „What the page must not say":

```markdown
## How it compares with Ledgerly

Kind: vs.

| What a buyer weighs | Wordbill | Ledgerly | Ahead |
| --- | --- | --- | --- |
| Word counts | Counts the words of each source file. [fact: What it does] | It does not count words. [source: https://ledgerly.example/features, read 2026-12-17] | Wordbill |
| Price | Costs $12 a month, or $120 a year. [fact: What it does] | Plans from $9 a month. [source: https://ledgerly.example/pricing, read 2026-12-17] | Ledgerly |
```

`brief write` takes it as `"compare"`:

```json
{
  "competitor": "Ledgerly",
  "kind": "vs",
  "rows": [
    {
      "what": "Price",
      "ours": { "text": "Costs $12 a month, or $120 a year.", "fact": "What it does" },
      "theirs": { "text": "Plans from $9 a month.", "source": { "url": "https://ledgerly.example/pricing", "read": "2026-12-17" } },
      "ahead": "competitor"
    }
  ],
  "noRowAhead": "<only where no row has the competitor ahead: why>"
}
```

- **Kinds:** `vs` (one against one, „Wordbill vs Ledgerly") and `alternatives`
  („alternatives to Ledgerly").

The rules `brief write` and `brief-check` add for it (`lib/comparison.mjs`), beside a
page brief's own:

- the competitor has a record (below, „The competitor records"); the comparison holds
  `comparisonMinRows` rows at least, each showing both sides;
- the product's side rests on the product record; the competitor's side is a line of
  its record, with the same page and the same date, read at most
  `competitorLineMaxDays` days before the brief is written;
- a row's „what a buyer weighs" is a feature or a price, and no side resting on a fact
  ranks the product above others („best", „cheapest", „the only"): only a sourced line
  may;
- at least one row has the competitor ahead, unless `noRowAhead` says why none does;
- at most `maxComparisons` comparison briefs over `newPagesWeeks` weeks, counted within
  `maxNewPages`; its route is in `articlesRoute` like any new page's.

`brief-check --page` adds for a comparison page: the page states the date each of the
competitor's lines was read (2026-12-17, 17 December 2026, December 17, 2026, 17. 12.
2026, or the buyers' language's long form), and uses no ranking word that no sourced line
uses. These follow the conditions the EU and the FTC set for comparative advertising: an
objective comparison of features a buyer can check, price included. The plugin checks
the words; it is not legal advice.

A comparison **needs a refresh** when a line it rests on left the record, was read
again, is older than `competitorLineMaxDays`, or was found changed or gone by the newest
`competitors check`. `brief list` says so, with why, and the report lists it; for a live
page it is under „What needs you". `brief write --refresh` replaces the brief, keeping the
date it was first written (`written …, refreshed …`), and no cap counts it;
`brief draft-branch <slug> --refresh` puts it with its new draft on
`discovery/refresh-<slug>-<date>`.

## The tuning briefs

A tuning brief (part 5) is one fix to a page already on the site: a new title and
description for a page Google shows but people rarely click, links between pages, a
quiet page retired with a redirect, a page written from a brief refreshed where its
facts, sources or question no longer hold, or an update to what any page says, where
the product outgrew its words or an answer belongs on it rather than on a new page. The
plugin never makes the fix: the brief
goes on a branch, `discovery/tune-<slug>`, and whoever builds the site makes the change
once the owner merges it. It is kept at `discovery/tuning/<page>-<date>.md`, written by
`discovery-harness tune write` alone:

```markdown
# Tune /features/word-counts: a new title and description

Tuning brief for a page of Wordbill's site, written 2026-12-17. Language: en.

- Page: /features/word-counts
- Kind: title

## Why

- Shown 1,329 times in Google over the 4 weeks to Dec 13 at place 7.9 on average, and clicked 1.2% of the time; the site's 3 other pages at places 1 to 10 were clicked 4.5% of the time.

## Searches it shows for

- word count invoice — 883 shown, 45 clicks, place 4.1

## Now

- Title: Word counts for .docx, .xliff and .txt | Wordbill
- Description: Wordbill counts the source words and attaches the count.

## Change to

- Title: Word count on every invoice: .docx, .xliff, .txt
- Description: Wordbill counts the source words and attaches the count to each invoice.

## What the words rest on

- Counts the words of each source file: .docx, .xliff and .txt. [fact: What it does]
```

A `links` brief holds „Links to add" (`- On /blog/invoice-per-word, link "minimum fees
for small jobs" to /blog/minimum-fees. Why: …`) in place of „Now" to „What the words rest
on"; a `retire` brief „Redirect" (`- To: /`, `- Why: …` and how: a permanent redirect,
the page out of the sitemap and the site's own links); a `refresh` brief „Refresh"
(`- Brief: <the page brief's slug>`); an `update` brief „Edits", each quoting the page's
words as it read that day:

```markdown
## Edits

1. Replace "Wordbill counts the source words and attaches the count." with: Wordbill counts the source words of .docx, .xliff and .txt files and attaches the count. [fact: What it does]
   Why: The page names no format, and buyers ask which files count.
2. After "Every invoice with its word count", add: Agencies expect the word count on the invoice. [source: https://translatorsforum.example/t/minimum-fees, read 2026-12-17]
   Why: It says why the count is there.
```

An update has no signal of its own: the run reads a page (WebFetch) against the
product record and the app's recent changes (`tune` lists the changelog entries of the
last `pageQuietWeeks` weeks as `changes`), and against the week's candidates that
`"extend"` it. Its slug is `<page>-update-<date>`, so it may go beside another fix.

`discovery-harness tune` gathers the week's evidence and gives each page its signals,
each in plain words with the numbers it measured:

- `title`: shown at least `tuneMinImpressions` times over the last `tuneWeeks` final
  search weeks, at an average place of `tuneMaxPosition` or better, and clicked at less
  than `tuneClickShare` of the rate of the site's other pages there. The rate compared
  with is the site's own, never an industry figure; with fewer than two such pages
  there is nothing to compare, and no signal.
- `links`: no other page links to it (the homepage aside); a link its brief's „Links"
  asks for is not on the site.
- `refresh`, for a page written from a brief: a claim rests on a section of the product
  record that is gone or no longer holds its numbers; its question was retired; with
  `--fetch`, a source no longer answers or holds its numbers; it moved nothing (below).
- `retire`: it moved nothing, or its question was retired. A page moved nothing when it
  has been in the sitemap `pageQuietWeeks` weeks (by the index takes), Google showed it
  not once in the last `pageQuietWeeks` search weeks, and, for a page with a question,
  no answer this week names the product or cites it. The homepage is never retired. A
  page the plugin has no brief for can be flagged only this way, because the plugin
  cannot know what it claims.
- `split`: two of the site's pages take turns for one search (the `split…` defaults
  below), so neither holds it. Both pages carry it, each naming the other. It is fixed
  on the weaker page with a fix that exists: `links`, an `update`, or a `retire` that
  merges it into the stronger page and redirects there.

The JSON `tune write` takes, by kind:

```json
{ "route": "/features/word-counts", "kind": "title",
  "title": "…", "description": "…",
  "claims": [{ "text": "…", "fact": "What it does" }, { "text": "…", "page": "2026-12-17" }] }
{ "route": "/blog/minimum-fees", "kind": "links",
  "links": [{ "from": "/blog/invoice-per-word", "text": "minimum fees for small jobs", "to": "/blog/minimum-fees", "why": "…" }] }
{ "route": "/about", "kind": "retire", "redirect": { "to": "/", "why": "…" } }
{ "route": "/blog/minimum-fees", "kind": "refresh", "brief": "minimum-fees" }
{ "route": "/features/word-counts", "kind": "update",
  "edits": [{ "now": "…the page's words…", "to": "…", "why": "…", "fact": "What it does" },
            { "after": "…the page's words…", "to": "…", "why": "…", "change": { "commit": "5d6e7f8", "date": "2026-12-10" } }] }
```

The rules it holds every tuning brief to (`lib/tuning.mjs`):

- the page and the kind are among the week's picks (`tune save`), so its „Why" and its
  searches are the week's evidence, copied, and hold no number the history does not;
  a `links` pick may rest on the run's judgment alone, and its links then say why;
- at most `maxTuningPerWeek` tuning briefs a week, of every kind, and a page is tuned
  once in `tuneRepeatWeeks` weeks, so a change can be judged before the next; an update
  keeps a page true and does not wait. The cap is a ceiling, never a target;
- a title is at most `titleMaxChars` characters and a description `descriptionMaxChars`;
  the title holds each word of four letters or more of the search the page shows for
  most (or a word that starts as it does); every number in either is in a claim, and
  every claim rests on the product record or on the page as served (`"page"`, the day
  it was read); no rating, no quote, no ranking word („best", „the only") no claim says;
- a link starts or ends at the page, joins two pages of the site that are not linked
  already, its words state no number the target's title or heading does not, and its
  why states no number; at most `maxLinksPerBrief` links;
- a page is retired only to another page of the site, never itself retired, and
  never the homepage;
- a refresh names the page's own brief, which `brief write --refresh` writes again from
  the product record as it stands before `tune draft-branch` puts both, with the page's
  new text, on the branch;
- an update holds 1 to `maxEditsPerUpdate` edits, each replacing words of the page
  (`"now"`) or adding after them (`"after"`), words `tune write` finds on the page as
  served (or in its source file before launch) that day; each edit's new words rest on
  a fact, a commit of the app or a dated source, as a page brief's claims do, say why,
  and use no ranking word unless sourced.

`tune check` reads the site weekly for each tuning brief: the new title served, the
links in place, the redirect answering 301 or 308 to its page, a refresh's branch merged,
an update's new words on the page.
The first week a fix is seen live, the report sets its page's numbers in the
`tuneWeeks` weeks before against the `tuneWeeks` weeks from then on: "too early" until
those weeks are final, "noise" for a change of fewer than `tuneNoiseClicks` clicks. A
retired page is measured by the page it leads to. A refresh or retire not live
`tuneWeeks` weeks after it was written is under „What needs you".

### Articles about an app change

An article about a change to the app (part 6) is a page brief with two more sections,
after „What only …": what changed, each claim resting on a commit of the app
(`[change: <commit>, <its date>]`), and the screenshots the page shows:

```markdown
## What changed in v1.4.0

1. Since v1.4.0, a job due within 24 hours takes a rush fee of 25%. [change: 5d6e7f8, 2026-12-10]

## Screenshots

- invoice-rush.png: An invoice with its rush fee line — /invoices/demo at 5d6e7f8 — steps: click #rush; wait for .rush-line
```

`brief write` takes it as `"change"`: `{"release", "claims": [{"text", "change":
{"commit", "date"}}], "screenshots": [{"name", "shows", "path", "commit", "steps":
[{"click"} | {"type", "text"} | {"wait"} | {"waitFor"}]}]}`. Its rules, beside a
brief's:

- every claim of „What changed" rests on a commit the app's HEAD holds, under its date;
  a number in it is in that commit (its message or the lines it adds) or in the
  release's name;
- what only the product can say still rests on the product record, never on a commit:
  a change the article builds on is written into the record first;
- a screenshot is named like `rush-fee.png`, shows a path of the app (`/invoices/new`)
  at a commit a claim rests on, with at most these steps: `click <selector>`,
  `type <selector> = <text>`, `wait <milliseconds>`, `wait for <selector>`; at most
  `maxScreenshots`;
- it answers a buyer question of the set (`questionId`): a change that answers none goes
  in the changelog alone; and it shows the change at work in at least one screenshot;
- it is held to every rule of a new page above, substance included: a change alone is
  no page;
- at most `maxArticles` articles over `newPagesWeeks` weeks, within `maxNewPages`.

`changes shoot <slug>` takes the screenshots from `appUrl` + each path, only where the
app's checkout holds the screenshot's commit, with a Chrome, Chromium, Edge or Brave on
the machine (`DISCOVERY_HARNESS_BROWSER` names another), headless, in an empty profile
made for the run and removed after it, at `screenshotSize`. They wait in
`<state>/screenshots/<slug>/` (outside git), each beside a record of its address,
commit, the app's HEAD then, the day and the browser. `brief-check --page` and
`changes draft-branch` refuse a page that shows an image that is none of its
screenshots; `changes draft-branch <slug> --draft <file>` puts the brief, the draft and
the screenshots (`discovery/drafts/<slug>/<name>.png`) on
`discovery/change-<slug>-<date>`.

### Research pieces

A research piece (part 7) is a page brief with one more section, after „What only …":
what the research found, each claim resting on a step of one attempt of an approved
protocol (`[run: <step>]`), the attempt named, and the screenshots the page shows:

```markdown
## What the research found

- Protocol: minimum-fee-walkthrough
- Attempt: 1
- Screenshots: none

1. A 600-word job at $0.1 a word comes to a total of 60. [run: above]
2. A 300-word job comes to 40, the minimum fee. [run: below]
```

`brief write` takes it as `"research"`: `{"protocol", "attempt", "sampleLine",
"disclaimer", "screenshots": [names], "claims": [{"text", "run": {"step"}}]}`. Its rules, beside a
brief's:

- the protocol stands approved, the attempt ran it as it stands, and the brief answers
  the protocol's question at its route;
- a number in a claim is in what its step recorded (its record, its output, the page it
  read, the file a model's answer was saved as), and a quote is words it recorded; a
  claim on a public page a read step kept counts as sourced;
- a tutorial shows only steps that worked, and every step it ran; a case study's sample
  step worked, and it shows two screenshots at least; a study reports every variant it
  named, the poor and the failed ones included; an analysis rests only on its records,
  each subject's record was read and a claim rests on it;
- an explainer rests only on what its steps read: the official text was read; a claim
  names the instrument's reference, and a claim on the official text the day it takes
  effect; each obligation has a claim on its step naming its article, and each
  deadline a claim on its step giving its date, a date the text that step read holds;
  and the page says, in the buyers' language, that it is not legal advice
  (`disclaimer`, a line `brief-check --page` finds on the page);
- a sample made for the piece, or a third party's, is said on the page
  (`sampleLine`);
- every screenshot is one the attempt took; it is held to every rule of a new page
  above, and it takes the place in the ceiling its protocol held.

`research draft-branch <slug> --draft <file>` refuses a draft `brief-check --page` would
fail, or a brief the run no longer bears out, and puts the brief, the draft, the
protocol, the attempt's record (`discovery/drafts/<slug>/run.json`), the screenshots and
what the steps made (`discovery/drafts/<slug>/files/`, at most `researchFilesMaxBytes`)
on `discovery/research-<slug>`. `research rerun <slug>` runs a published tutorial again
and says which steps broke and which outputs changed since the attempt its brief rests
on; `research` lists the tutorials due for one (`rerunDue`).

## The changelog entries

A changelog entry (part 6) says what changed in one release of the app, in the words a
buyer reads, each line resting on the release's real commits. It is kept at
`discovery/changelog/<release>.md`, written by `discovery-harness changes write` alone,
and goes on a branch, `discovery/change-<release>-<date>`, for whoever builds the site
to show it:

```markdown
# Wordbill v1.4.0

Changelog entry for Wordbill's app, written 2026-12-17. Language: en.

- Release: v1.4.0
- Released: 2026-12-14
- Commits: v1.3.0..v1.4.0

## What changed

- Jobs due within 24 hours take a rush fee of 25%. [change: 5d6e7f8, 2026-12-10]
```

A **release** is a version tag the app's HEAD holds (`v1.4.0`, `1.4`, `2026.12.1`),
from the tag before it; with no version tags, an ended ISO week of commits (`2026-W50`).
The first time, it is the newest tag alone, or with no tags the last
`changeStartWeeks` weeks as one entry: nothing older is written about. After that,
every release since the newest entry. `discovery-harness changes` lists each with its
commits under `appRoot`: the message, the date, each file's part (`code`, `test`,
`deps`, `ci`, `docs`, `tooling`), whether it is `internal` (no code changed, or its
message says it is a chore, a refactor, a test or a dependency bump), the words it adds
that a user may read, and its diff, trimmed. The run judges which changes a buyer could
see or use, and the owner confirms them.

The rules `changes write` holds an entry to (`lib/change.mjs`):

- one entry a release, with at least one change and at most `maxChangesPerEntry`;
- every change names commits of the release, none of them internal;
- a number in a change is in its commits, in the release's name, or in the section of
  the product record it also rests on (`[fact: …]`);
- no rating, no quote, no ranking word („best", „the only").

## The research protocols

A piece of original research (part 7) is one of five kinds, each shipped with the
first-hand material it gathered:

- a **tutorial** (`tutorial`): one real task done with the product, every step run;
- a **case study** (`case`): the product applied to one sample, before and after;
- a **study** (`study`): a question near the product's subject answered by measuring,
  either an experiment (the same input through several variants: models, settings,
  tools) or a survey of public pages (the same checks on each of several pages, each
  page a variant), every variant and measure named before it runs;
- an **analysis of real cases** (`analysis`): what happened in past cases, from public
  records alone (a regulator's decision, a court's ruling, an official report, the
  organisation's own statement), each read on a named date;
- a **regulatory explainer** (`explainer`): one law, rule or guidance of the product's
  `regions`, explained from its official text: its reference, the day it was adopted
  and the day it takes effect, whom it affects, each obligation with its article, each
  deadline as the text dates it, and a line that the page is not legal advice.

Not every kind fits every product: a product that transforms nothing has no case
study, and one with no public subject to survey no study. A kind is used only where a
question clears its bar. Each begins as a research
protocol at `discovery/research/<slug>.md` in the site's repository, written by
`discovery-harness research protocol` alone, and nothing of it runs before the owner
approved it (`research approve <slug>`). The protocol says, before anything runs, what
the piece asks, how the run answers it, on what sample, with which variants and
measures, and under which limits:

```markdown
# How to bill a job below an agency's minimum fee, step by step

Research protocol for Wordbill's site, written 2026-12-17. Kind: tutorial. Language: en.

- Question: q02
- Route: /blog/minimum-fee-walkthrough
- Approved: 2026-12-18, protocol 1a2b3c4d5e6f

## Why it is worth it
## What answers it now
## What only a run can show
## Method
## The sample
## Variants
## Steps
## What is measured
## Whom it is about
## The law it explains
## Limits
## The protocol as the run reads it
```

The last section holds the protocol as JSON, which is what the run reads; the sections
above it say the same in words for the owner. `research protocol` takes it on stdin:
`{"kind", "title", "questionId", "route", "evidence", "ranksNow": [{"url", "read",
"lacks"}], "firstHand", "method", "sample": {"kind", "what", "permission"},
"variants": [{"id", "label"}], "steps": [...], "measures": [...], "dependsOn": [...],
"subjects": [{"name", "step"}], "people", "instrument": {"name", "reference", "region",
"adopted", "inForce", "text"}, "affected", "obligations": [{"text", "article", "step"}],
"deadlines": [{"date", "what", "step"}], "limits": {"steps", "minutes", "usd",
"estimate"}}`. A step has an `"id"`, what it
`"does"` for the reader, a study's `"variant"`, and exactly one of:

- `"command"`: a command run in the piece's scratch folder, as a reader would type it;
- `"sample"` with `"input"`: one of the settings' sample commands, run on that input;
- `"ask"` (an assistant: `chatgpt`, `perplexity`, `claude`, `gemini`) with `"prompt"`
  and `"save"` (the file its answer is saved as, such as `index.html`): a model asked
  by the plugin itself, whose cost it counts;
- `"read"`: `{"url", "find": [words to look for], "record": "regulator" | "court" |
  "official" | "organisation"}`: a public page read and kept as it was that day, with
  each word looked for found or not; an analysis's records name their kind;
- `"shoot"`: `{"name": "before.png", and one of "step" (with "file") | "path" (of the
  app) | "url"; "steps"}`: a screenshot of a step's output, of the app's demo copy, or
  of an address, with the same steps a brief's screenshots take.

The approval names the protocol's fingerprint (12 hex characters of what the owner
approves): a protocol changed after it, by hand or through the tool, is no longer
approved and waits for a yes again. Its rules:

- it answers a buyer question of the set (`questionId`), with the evidence in one line,
  the pages that answer it now and what each lacks, and what only a run can show;
- its page sits directly in `articlesRoute`, one level deep, at no page the site has;
- a method, written before the run;
- a sample, where a step runs the product on one or a screenshot shows an address:
  `own` (the owner's), `made` (made for the piece, and labelled as a sample on the
  page) or `permission` (a third party's, with who gave it and when);
- a tutorial runs two steps at least; a case study runs the product on its sample and
  shows it in two screenshots at least, before and after; a study names two variants at
  least and what it measures, every step that runs or reads something belongs to a
  variant, and every variant runs or is read;
- an analysis reads two public records at least and runs nothing; it names the
  organisations its cases are about (`subjects`), each with the read step of a record
  that names it, and says how it treats people (`people`): it names no one a record
  does not name, and never a whistleblower, a victim or a witness who has not made
  themselves public; it has no sample;
- an explainer reads and runs nothing else: every read names its kind of record, and
  the instrument's `text` is the read step of its official text (`official`); it names
  the instrument (`name`, `reference`, `adopted`, `inForce`, a `region` of the
  settings' `regions`), whom it affects (`affected`), at least one obligation with its
  article and the step that reads it, and each deadline (`date`, `what`, `step`); it has
  no sample; at most `maxExplainers` explainers are begun over `newPagesWeeks` weeks,
  within `maxNewPages`, and they do not count within `maxResearch`;
- at most `researchMaxSteps` steps and `researchMaxReads` pages read; limits never past `researchLimits`; where a step
  runs the owner's own commands, which spend on the owner's own accounts the plugin
  cannot see, `limits.estimate` says what a run of them may cost;
- a tutorial's `dependsOn` names files of the app (`appRoot`) its steps depend on;
- no page added before that moved nothing (`held`), and at most `maxResearch` pieces
  begun over `newPagesWeeks` weeks, within `maxNewPages`: a protocol takes its page's
  place in the ceiling from the day it is written.

### The research runs

`research run <slug>` runs an approved protocol, unchanged since its approval, step by
step, as a new attempt under `<state>/research/<slug>/attempt-<n>/`, outside git:

- a `command` step runs in the attempt's own work folder (`DISCOVERY_HARNESS_WORK`),
  the app's folder in `DISCOVERY_HARNESS_APP` and its own output folder in
  `DISCOVERY_HARNESS_OUT`; a `sample` step runs its sample command (`samples`) from the
  project root. Neither sees the assistants' keys. Each is stopped after
  `limits.minutes`, and its exit code, the last `researchOutputChars` of its output,
  the minutes it took, the files it made and any cost it reports (`cost-usd: <n>`) are
  kept;
- an `ask` step is a model call the plugin makes, with no web search, its answer at
  most `researchMaxTokens` long. Its cost is counted from the tokens the API reports and
  `modelPrices`, and a call whose worst cost would pass `limits.usd` with what is spent
  is not made; nor is one whose model has no known price;
- a `read` step fetches the page and keeps it (`page.html`, its text in `page.txt`)
  with the day, its status and which words were found; a record that does not name
  the subject it should is a failed step;
- a `shoot` step takes its screenshot as `changes shoot` does (an empty profile,
  `screenshotSize`), of a step's file served on this machine alone, of `appUrl` + a
  path (never production), or of an address, and measures the page's basic checks
  (its language, its title, its main headings, images without alt text, form fields
  without a label, links without text).

A failed step is recorded as failed, and the steps that rest on it as not run: every
later step of a tutorial or a case study, the later steps of the same variant in a
study, and only the screenshot of that record in an analysis. Nothing is retried
quietly. A protocol that ran already runs again only with `--again`, and every attempt
is kept: `research show <slug>` lists them.

## The competitor records

What the plugin knows of each watched competitor (part 4), one file each at
`discovery/competitors/<slug>.md` in the site's repository, written by
`discovery-harness competitors write` alone. They are decisions like the product record,
so a change shows in the repository's history, and everything in them comes from
public pages.

```markdown
# Ledgerly, as discovery-harness reads it

Watched since 2026-12-17, written 2026-12-17. Site: https://ledgerly.example.

## What it is

- Invoicing for small agencies and freelancers. [source: https://ledgerly.example/, read 2026-12-17]

## Prices

- Plans from $9 a month. [source: https://ledgerly.example/pricing, read 2026-12-17]
```

Its sections, in this order, each where it holds a line: „What it is" (always), „What it
offers", „What it does not offer", „Prices", „Who it is for". `competitors write` takes:

```json
{ "name": "Ledgerly", "site": "https://ledgerly.example",
  "lines": [{ "section": "Prices", "text": "Plans from $9 a month.", "source": { "url": "https://ledgerly.example/pricing", "read": "2026-12-17" } }] }
```

The rules it holds a record to (`lib/competitor.mjs`):

- the competitor is one of `competitors`; at most `maxCompetitorRecords` competitors
  have a record;
- every line rests on a page, with its address and the date it was read, not after
  today; never on the product's own domains, an AI answer or the product record;
  `--fetch` also has every page answer and hold its lines' numbers;
- a line says what the page says in plain words, never as a quote; a rating rests on
  the site that shows it, never on the competitor's own site;
- a line is in the record once.

`competitors check` reads every page the records rest on, once a week (step 9 of the
weekly run), and finds each line holding, changed (a number of it is gone from the
page) or gone (the page does not answer). The weekly run the owner types reads a
changed page again and writes the record with what it says now.

## The mention drafts

A mention draft is text for the owner to post on another site (part 3), where the AI
assistants cite a page when they answer a buyer question without naming the product.
`discovery-harness places` ranks those pages; `discovery-harness mention write` alone
writes a draft, under `<main tree>/.discovery-harness/mentions/` (git ignores it): the
draft and where it stands as `<slug>.json`, and the copy the owner reads as `<slug>.md`.
`skipped.json` holds the places set aside, with why. The plugin never signs in, posts,
sends or fills a form.

The kinds of draft:

- `listing` — the product's entry on a directory or review site: its fields, as the
  site's form asks for them.
- `reply` — a reply in a forum or Q&A thread: it answers the thread's question first,
  and says that the poster makes the product.
- `pitch` — a short note to the author of an article that lists tools: what the product
  is and the facts that fit it to the list; it says that the sender makes the product.
- `correction` — a note to a site whose page an AI assistant cites for a wrong claim
  about the product: what the page says, word for word (`wrong`), and the fact from the
  product record that corrects it; it says that the sender makes the product and offers
  nothing. Only a page the fact check (`<week>/facts.json`, the last 12 weeks) routed to
  a correction can take one.
- `review-request` — a neutral note the owner sends their own customers, asking for an
  honest review on a review site that the answers cite and that lists the product with
  few reviews. It offers nothing for the review.

The JSON `mention write` takes:

```json
{
  "kind": "reply",
  "place": { "url": "https://translatorsforum.example/t/minimum-fees", "title": "Minimum fees for small jobs?" },
  "questionIds": ["q02"],
  "evidence": "ChatGPT and Claude cite this thread for the minimum-fee question without naming Wordbill",
  "language": "en",
  "rules": { "url": "https://translatorsforum.example/rules", "read": "2026-12-17", "says": "Makers may answer when they say so in the post." },
  "claims": [
    { "text": "Wordbill applies each client's per-word rate and minimum fee.", "fact": "What it does" },
    { "text": "Agencies expect the word count on the invoice.", "source": { "url": "https://translatorsforum.example/t/minimum-fees", "read": "2026-12-17" } }
  ],
  "mustNot": [{ "text": "It does not translate anything.", "fact": "What it never does" }],
  "disclosure": "I make Wordbill.",
  "text": "Bill words times your rate … \n\nI make Wordbill. It applies each client's per-word rate and minimum fee for you."
}
```

A `listing` gives `fields` (`[{ "name", "text" }]`) in place of `text`; a
`review-request` gives `"incentive": "none"`; a `correction` gives `wrong`, the page's
wrong sentence as it stands there, `"incentive": "none"` and the disclosure.

The rules `mention write` holds every draft to (`lib/mention.mjs`):

- every claim rests on a section of the product record or on an outside source with the
  date it was read, as in a page brief; every number, rating and quote of the text is in
  a claim, so the plugin never writes a review, a rating or a testimonial;
- a `listing`, a `reply` and a `review-request` name the place's rules, read that day,
  and what they say of makers posting; a place whose rules forbid it is set aside with
  `places skip`, and never proposed again;
- a `reply` and a `pitch` hold the disclosure as given, and it names the product; a
  `reply` names the product nowhere in its first paragraph;
- a `review-request` offers nothing for the review and asks only for an honest one;
- the text is at most `mentionMaxChars` long for its kind;
- one draft of a kind per place, one draft per site in `mentionSiteDays` days (a review
  request aside), and at most `maxMentionsPerWeek` drafts a week.

When the owner says they posted a draft, `mention posted <slug> --url <address>` records
where; `mention check` fetches each posted address weekly and records whether it is
still up and still names the product. The report's "Mentions on other sites" shows the
week's picks, the drafts waiting, and for each post whether this week's answers that
cite its place name the product.

## The social post drafts

A social post draft is text for the owner to post on the product's own profile on a
social network (`social` in the settings), so the people who follow it read what the
site published. `discovery-harness posts due` lists what a post could be about;
`discovery-harness posts write` alone writes a draft, under
`<main tree>/.discovery-harness/posts/` (git ignores it): the draft and where it stands
as `<slug>.json`, and the copy the owner reads as `<slug>.md`. The plugin never signs
in or posts; the one thing it sends is a draft the owner approved, to their scheduler
as a draft there (below). Replies on forums and other people's threads are mention
drafts (above), never posts.

The kinds of draft:

- `article` — about a page of the site that is live, written from a brief: it leads with
  one thing the brief says (its finding) and links to the page. One per network for each
  page, and one more after the page is refreshed.
- `news` — about an item of the watch list that a weekly run weighed as worth acting on
  (an explainer, an update, a tutorial or a question; never `none`), from a regulator, an
  official journal or a release feed, never a news site. It rests on the item's own
  page, read before drafting.

The JSON `posts write` takes:

```json
{
  "kind": "article",
  "network": "linkedin",
  "language": "en",
  "article": "per-word-minimum-fee",
  "claims": [
    { "text": "Translators bill a minimum fee whenever words times rate comes to less." },
    { "text": "Agencies expect the word count on the invoice." }
  ],
  "text": "A small job still earns your minimum fee: … \n\nhttps://wordbill.example/blog/per-word-minimum-fee",
  "linkInComment": false
}
```

An `article` post names its brief by its slug, and its claims by their text: each is one
of the brief's own claims, which the draft keeps with its basis. A `news` post names the
item by its id (`"item": "w01-1a2b3c4d"`, from `posts due` or `watch show`), and gives
each claim with its basis, as in a page brief, and `mustNot` where the record's "never
does" lines touch it. `"linkInComment": true` leaves the link out of the text, for the
owner to put in the first comment.

The rules `posts write` holds every draft to (`lib/post.mjs`):

- the network is one the settings name a profile on;
- the post leads with its first claim, the finding: its first paragraph says it;
- every number, rating and quote of the text is in a claim; an `article` post's claims
  are its brief's, so it says no more than its page;
- an `article` post's page is live (an index take lists it), and the post links to it,
  in the text or, with `linkInComment`, in the first comment;
- a `news` post's item was weighed as worth acting on and is no news story; one claim
  rests on the item's own page, and none on a news source of the watch list;
- a post links only to its page, the item's own page or the site;
- the text is at most the network's length (`SOCIAL_NETWORKS`, a link counted as the
  network counts one), with `postMaxHashtags` hashtags at most;
- one post per network for each page (each refresh is a page again) and each item; at
  most `maxPostsPerWeek` drafts a week, and the news posts of a week are about
  `maxNewsPostsPerWeek` item at most.

When the owner says they posted a draft, `posts posted <slug> --url <address>` records
where; `posts dropped <slug> --why <text>`, that they will not. The report's "Posts for
your social profiles" shows the drafts waiting and those posted or dropped in the last
four weeks; its "What needs you" counts the drafts waiting.

Where `scheduler` names one, a draft the owner approved in the run they typed, one by
one, goes there with `posts send <slug> --approved`: the text alone, saved as a draft
on the channel of the settings' profile (a post whose link goes in the first comment
leaves the comment to the owner). It is the one thing the plugin sends anywhere, and
nothing is published: the owner schedules or deletes it in the scheduler. A scheduled
run sends nothing. The draft then stands `in-scheduler`, with the scheduler's id for it
(`"scheduler": { "name", "id", "channel", "sent", "state" }`). Each week `posts check`
asks the scheduler where it stands: still a draft or scheduled there; failed (its
reason kept, and "What needs you" says so); removed there (the draft waits for the
owner again); or sent, and then posted, with the address where the scheduler gives one
(where it gives none, `posts posted --url` adds it when the owner does).

## The watch list

The sources the weekly run reads for news of the product's field, at
`discovery/watch.md` (`watchPath`) in the site's repository, written by
`discovery-harness watch write` alone. Claude drafts it from the product record, the
regions and the app's dependencies (`watch evidence`); the owner confirms it.

```markdown
# Watch list for Wordbill

Version 1, confirmed 2026-12-17.

| Id | Kind | Region | Name | Address | Why |
| --- | --- | --- | --- | --- | --- |
| w01 | regulator | US | Revenue Office | https://revenue.example/news/rss | Sets what a business reports about the freelancers it pays. |
| w02 | journal | US | Federal Notices | https://notices.example/feed.atom | Where a new rule on payments to contractors is published. |
| w03 | releases | global | XLIFF standard | https://xliff.example/news | Wordbill counts the words of .xliff files. |
| w04 | news | US | Translators' Weekly | https://translators-weekly.example/feed | What freelance translators talk about this week. |
```

- **Kinds:** `regulator` (a regulator's own news, guidance or decisions), `journal` (the
  official journal laws and rules are published in), `releases` (a tool or a standard
  the product rests on), `news` (the field's news: a signal of what buyers may ask,
  never a source a page cites; `brief write` refuses a claim resting on a news source
  of the list).
- **Regions:** a regulator and a journal name one of the settings' `regions`; releases
  and news may be `global`. With `regions` set to `global`, any region is taken.
- **Addresses:** a feed (RSS or Atom) where the source has one, else the page that
  lists its news; `watch write --fetch` refuses an address that does not answer or
  shows no items. At most `watchMaxSources` sources, each once.
- **Ids** stay with their address; one removed is listed as retired and never given to
  another source. A change raises the version and the confirmed date.

`watch write` takes `{"sources": [{"kind", "region", "name", "address", "why"}]}` on
stdin. `watch check` reads each source in the regions once a week. The first read of a
source only notes what it shows; from the next, each item it had not shown is new (at
most `watchItemsPerSource` a week). For a new item from a regulator or a journal it
reads the item's page (`watchItemReads` a week) and finds the dates it names; an item
that sets one within `watchUrgentDays` days is urgent and goes in the report's „What
needs you". A source outside the regions is left out and named. What was seen is kept
under `<state>/watch/` (`watchStatePath`), outside git. `watch save` records the run's
verdict on each new item: `explainer` (a regulatory explainer of the rule, a research
piece of that kind), `tutorial` (with `question`, the buyer question it answers), `update` (with
`route`, the page it changes), `question` (with `question`, a buyer question to propose
to the owner) or `none`; each with a `note` saying why. `watch check` also reads again
the official text each published explainer rests on, and records whether it changed
since the run read it; a change goes in the report's „What needs you", and the run
proposes an update to the page.

## The native examples

Passages from pages first written in the buyers' language, by people who write about the
product's field for a living, at `discovery/native/<language>.md` (`nativeExamplesPath`)
in the site's repository: one file per language the run drafts in. The run reads them
before it drafts, for how the field's own writers put things, never to copy a line; and
the blind native reader (`native-check`) is calibrated on them. Claude writes the file
from pages it read that day (`native-check read <address>` prints a page's prose as it
renders, never a summary of it); it is committed with the run's other records.

```markdown
# Native examples: en

Written 2026-12-17. Passages quoted from pages first written in English, by people who write about freelance translation for a living, as each page showed them on the date named.

## Translators' Guild — https://translators-guild.example/guides/first-invoice

Read 2026-12-17.

> Most agencies will not pay an invoice that leaves out the word count. Put it next to the rate, not on a separate sheet.

> If a job comes in under your minimum, bill the minimum. Say so on the invoice, so nobody thinks you made a mistake.
```

- **The title** names the language, as the settings' `language` spells it.
- **Each page** is a `## <name> — <https address>` section with a `Read <date>.` line,
  then its passages, each a run of `>` lines: whole sentences as the page has them, at
  least `nativeCheck.minChars` characters each.
- **The pages** come from `nativeCheck.minSites` sites or more, with
  `nativeCheck.minPassages` passages or more in all; none is on the product's own
  domains. A site first written in the language is one made where it is spoken (an
  association, an authority, a publication, a company founded there), never a site
  translated or localised from another language.
- `native-check examples --fetch` reads every page again and names each passage its
  page does not hold as quoted.

**The blind native reader.** `native-check text <file> --kind <kind>` reads a Markdown
text line by line: each heading whole, each paragraph and list item sentence by sentence,
each line in its own call of the Claude Code CLI (`claude -p`) that sees only its brief,
the line and the passage it stands in, with no tools, no settings, no MCP server and no
saved session, started outside the repository. The brief makes it a native writer of
that kind of text (`page`, `mention`, `post`, `changelog`, `question`) in the buyers'
language, for the buyers the product record names, and asks two questions that decide:
does the line read as carried over from another language, and does it read as written
by a language model rather than a person? A line the first run flags (either question,
or a rewrite a reader would notice) is read again until it has `nativeCheck.runs` runs;
most runs saying yes to either question **fails** it, most changing it materially makes
it an **edit**, anything else passes. A failing or edited line comes with a literal
English back-translation, the words that give it away and each distinct rewrite with how
many runs wrote it. Every paragraph of `nativeCheck.rhythmMinSentences` sentences or
more (never a list item, a heading or a question) also goes whole, with the heading
above it, to a second reader that is as blind and asks one question: does its rhythm
run flat or monotonous, its sentences of much the same length and build one after
another? It is read again like a flagged line, and most runs saying yes makes it
**FLAT**, with what makes it so and each distinct rewrite of the paragraph; a FLAT, like
a FAIL, exits 1. Nothing varies a text by itself: a flat paragraph is written again by
the run, from what the reader names. The questions' patterns are the readers' alone:
the run never hands them to the writer. `--out` keeps the read as JSON, and
`--previous` takes an earlier one, so a rewrite is sent alone with the lines whose
passage it changed and the paragraph that holds it. A read whose worst case passes `nativeCheck.maxRequests` calls stops before anything is sent.

`native-check calibrate` reads up to `nativeCheck.calibrationLines` sentences of the
native examples through the reader, and up to `nativeCheck.calibrationParagraphs` of its
passages of `nativeCheck.rhythmMinSentences` sentences or more through the rhythm
reader, and keeps what it found under `<state>/native/calibration-<language>.json`
(`nativeStatePath`), outside git. A native sentence should pass, and a native passage
should not read as flat: where one does, the reader is too strict in that language and
its FAILs or FLATs are advice. A read says where the reader stands: calibrated, not yet, out of date
(the examples or the model changed) or too strict.

## The history

Under `<main tree>/.discovery-harness/history/`, one folder per ISO week (`2026-W51`,
Monday to Sunday), each holding what is known of that week. `config show` gives the
folder as `historyDir`; git ignores `.discovery-harness/` through the clone's
`.git/info/exclude`, which `setup` and `config show` add to.

- `<week>/search.json` — that week's Search Console data: `period`, `final` (whether
  Google still marks a day of it incomplete), `totals` (impressions, clicks, click rate,
  position weighted by impressions, from the daily rows, so searches too rare for Google
  to list still count), `days`, `queries`, `pages` and `queryPages` (each search with
  the page Google showed for it), most seen first; and `generativeAi`: what Google's AI
  Overviews and AI Mode showed and sent that week, `totals` and `pages` (clicks,
  impressions, click rate; Google gives no position and no searches for them), already
  inside the numbers above. It is null for a week that ended before
  `generativeAiSince`, and holds `error` where Search Console refused that request.
  `googleUpdates`: what Google's search status dashboard confirmed ran that week, each
  with its `name`, `service`, `kind` (`ranking`: a core, spam or other update;
  `issue`: trouble with crawling, indexing or serving), `begin`, `end` (null while it
  runs) and `url`; an update Google only announced ahead counts from the day it was
  released. Null where the dashboard could not be read; the report then says nothing
  of it.
  Written by `search-data`.
- `<week>/index.json` — each sitemap page's index status as Google holds it during that
  week: `verdict` (`PASS` is indexed), `coverageState` (Google's words), `plain` (the
  report's words), the crawl and canonical fields, and `counts`. Written by
  `index-status`.
- `<week>/answers/<assistant>/<question id>.json` — each raw answer: the question, the
  model, the answer's text, its cited sources and the web searches the assistant ran
  to build it (`searches`: ChatGPT, Claude and Gemini report them, Perplexity does
  not), or the error where the call failed.
  `ai.json`'s `citedUrls` are the cited addresses on the product's own domains.
  Written by `ai-check`.
- `<week>/access.json` — whether the crawlers behind AI search may read the site:
  where robots.txt came from (`robotsFrom`: the live site, or before launch the site's
  source folder), the `routes` checked (the homepage and every page with a brief),
  each crawler's `barred` routes with the rule that bars it and the `signals` its
  robots.txt group gives it (`Content-Signal`: `search`, `ai-input`, `ai-train`, each
  `yes` or `no`), each such page's served HTML before JavaScript (`words`, `title`,
  `h1`, `missing`: its brief's own lines not in it, `noindex`, `canonical`,
  `elsewhere`: the canonical is another page, `lacks`: what its brief asked for and it
  lacks, of its title and the Article structured data with the author and both dates),
  and the `warnings` in plain words. Written by `index-status`.
- `<week>/facts.json` — what the fact check found, for the week of its fact answers:
  `savedAt`, the fact `answers` judged, each `claim` with its `verdict` (`correct`,
  `outdated`, `wrong`, `missing`, `confused`), the record line it is judged by, the
  cited page it rests on and whether that page `holds` it; and the `findings`, the
  wrong claims grouped, each with `repeats`, the earlier weeks it was seen in, whether
  it is `raised` to the owner, and its `routes` (`update` a page of the site,
  `correction` for another site, `memory` where no page carries it, `raised`). Written
  by `facts save`; the report, `history` and `mention write` read it.
- `<week>/ai.json` — each answer scored: `mentioned`, `cited`, `position` (among the
  products the answer names), `competitorsNamed`, `citedDomains`, `searches`, or `error`; with the
  question set's version, the names and competitors scored with, and the assistants
  left out for want of a key. Written by `ai-check`, again by `rescore`.
- `<week>/gaps.json` — the site's pages as `gaps` read them that week (`route`, `title`,
  `h1`), and the pages added that moved nothing (`held`). Written by `gaps`; `brief
  write` checks a new page's route and the pages it considered against it.
- `<week>/candidates.json` — the pages worth adding a run suggested that week, an empty
  list where none passed the bar: each candidate's `questionId`, `alsoAnswers`,
  `question`, `evidence`, `unique`, and `extend` (a page the site has) or `route` and
  `searches` (a new page). Written by `gaps save`; the report lists them, or says that
  nothing passed the bar.
- `<week>/places.json` — the places worth a mention a run picked that week: each
  pick's `url`, `key`, `kind` and `evidence`. Written by `places save`; the report lists
  them.
- `<week>/competitors.json` — what a re-read of the competitor records' pages found:
  `checkedAt`, `pages` (each address's `status`, `error`, a `hash` of its text and
  `changedSinceLastCheck`), and `lines` (each line's `slug`, `competitor`, `section`,
  `text`, `url`, `read`, `state`: `holds`, `changed` or `gone`, with the `missing`
  numbers or `why`, and `pageChanged`). Written by `competitors check`; the report and
  `brief list` read the newest.
- `<week>/tuning.json` — the pages worth a fix that week (part 5): `searchWeeks`, `cap`,
  `changes` (the changelog entries of the last `pageQuietWeeks` weeks),
  `pages` (each page's `route`, `title`, `description`, `links`, `linkedFrom`,
  `numbers`, `searches`, `brief`, `tuned` and `signals`, each `{ kind, why }`),
  `comparisons` that need a refresh, and the run's `picks` (`route`, `kind`, `why`,
  `searches`, `now`). Written by `tune`, its picks by `tune save`; `tune write` and the
  report read it.
- `<week>/tuned.json` — whether each tuning brief's change is live: `checkedAt` and
  `tunings` (`slug`, `route`, `kind`, `live`, `detail`). Written by `tune check`; the
  report finds the first week each fix was live from them.
- `<week>/changes.json` — the app's releases with no changelog entry yet (part 6):
  `takenAt`, `tagged`, `releases` (each `name`, `tag`, `from`, `to`, `since`, `until`,
  `date`, `more`, and its `commits`: `sha`, `short`, `date`, `subject`, `internal`,
  `strings`, `files`), and the run's `picks` (`release`, `notable`, `article`,
  `question`). Written by `changes`, its picks by `changes save`; the report reads it.
- `<week>/watch.json` — what the watch list's sources published since the last check:
  `checkedAt`, `listVersion`, `regions`, `sources` (each `id`, `name`, `status`,
  `error`, `baseline` where it was read for the first time, `new`, `more`), `dropped`
  (sources outside the regions, with `why`), `items` (each `id`, `source`, `kind`,
  `region`, `sourceName`, `title`, `url`, `published`, `summary`, `dates` it sets
  within `watchUrgentDays`, `due`, `urgent`, `read`), and `verdicts` by item id
  (`verdict`, `note`, `question`, `route`), and `texts`: each published explainer's
  official text read again (`slug`, `route`, `name`, `reference`, `url`, `read`,
  `hash`, `status`, `changed`). Written by `watch check`, its verdicts by
  `watch save`; the report reads it.
- `<week>/report.md` — the week's report. Written by `report`.
- `baseline.json` — `{ week, searchWeek, takenAt }`: the first week with an AI check,
  set by the first `report` and never moved.

## The secrets

The owner's, for this project only, in `~/.cache/discovery-harness/<project>/`
(`$XDG_CACHE_HOME` where set), where `<project>` is the main tree's folder name in
lowercase. Claude never reads them and never asks for a key in the conversation:
`discovery-harness doctor` says of each only whether it is set.

- `keys.env` — the AI assistants' keys, `NAME=value` lines: `OPENAI_API_KEY` (ChatGPT),
  `PERPLEXITY_API_KEY`, `ANTHROPIC_API_KEY` (Claude), `GEMINI_API_KEY`; and, only where
  approved posts go to Buffer (`scheduler`), `BUFFER_API_KEY`, the owner's personal
  Buffer API key. `doctor` makes
  the file, empty and readable by its owner alone. The dispatcher gives each key to the
  tool it starts, unless the environment already sets that key: the environment wins.
- `search-console.json` — the Google service account's key file, as Google Cloud
  downloads it. `SEARCH_CONSOLE_KEY_FILE` in the environment names another path. The
  plugin signs its token request with it (RS256, Node's own crypto) and asks only for
  read access to Search Console.

## The plugin's defaults

In `lib/defaults.mjs`, the same for every project:

- `questionsPath` — where setup puts the question set: `discovery/questions.md`.
- `productPath` — where setup puts the own product record: `discovery/product.md`.
- `briefsPath` — where the page briefs go: `discovery/briefs/<slug>.md`.
- `draftsPath` — where a page's draft text goes on its branch:
  `discovery/drafts/<slug>.md`.
- `maxNewPages`, `newPagesWeeks` — `brief write` refuses a third new page over 4 ISO
  weeks (this one and the three before), comparisons and articles included. A ceiling,
  never a target.
- `briefMinClaims`, `briefMinSourced` — a page says 5 things at least, and 2 of its
  claims rest on outside sources.
- `pageReviewMaxDays` — a page written from a brief that was not written or refreshed
  in the last 365 days is offered for a refresh by `tune`, so its „Last reviewed" date
  stays within a year.
- `authorNoteMaxChars` — the author's own note on a page („From the author") takes at
  most 1,200 characters.
- `candidateMinAssistants`, `candidateMinImpressions` — `gaps save` takes a new page
  only where 2 assistants or more answer its question without naming the product, or
  its searches were shown 50 times or more in the newest search week.
- `CRAWLERS` (a list, not a number) — the crawlers `index-status` reads robots.txt
  for: OpenAI's OAI-SearchBot, ChatGPT-User and GPTBot; Anthropic's Claude-SearchBot,
  Claude-User and ClaudeBot; Perplexity's PerplexityBot and Perplexity-User; Google's
  Googlebot and Google-Extended; Microsoft's Bingbot; Common Crawl's CCBot. Search
  crawlers and user fetchers barred from a page are a warning; training crawlers are
  only listed.
- `rawMinWords` — a page whose served HTML holds fewer than 50 words before JavaScript
  runs counts as written by JavaScript, which some AI crawlers never run.
- `generativeAiSince` — `search-data` asks what Google's AI answers sent only for
  weeks that end on or after 2026-05-18, the first day Search Console holds it.
- `splitWeeks`, `splitMinImpressions`, `splitMinShare`, `splitMinFlips`,
  `splitBothTop` — `tune` flags two pages as splitting a search where, over the last 8
  search weeks, the search was shown 100 times or more on the site's pages, two pages
  each took a tenth of those showings or more, the page Google showed most changed at
  least twice, and the two were not both in Google's top 5.
- `gapWeeks`, `gapWindowWeeks` — answers vary from run to run, so that bar must also
  have held in 2 of the last 4 ISO weeks (AI checks for a question, search weeks for
  searches) before `gaps save` takes a new page; an addition to a page the site has
  needs this week alone. `gaps` lists, per question, the web searches the assistants
  ran behind its answers that came back in 2 of those weeks.
- `factWeeks`, `factRepeat` — `ai-check` asks the fact questions once in 4 weeks; a
  wrong claim is a finding once 2 answers made it, this fact week and the ones before,
  and a single one is only listed (a claim about safety, legal standing, fraud, a data
  breach or a named person is raised to the owner at once).
- `mentionsPath` — where the mention drafts go, under the state folder, outside git:
  `mentions`.
- `maxMentionsPerWeek` — `mention write` refuses a fourth draft in one ISO week, and
  `places save` more than 3 picks.
- `mentionSiteDays` — one site takes one draft in 30 days.
- `placesWeeks` — `places` ranks the citations of the last 4 weeks with an AI check.
- `placesListed` — `places` lists the 20 places cited most.
- `mentionMaxChars` — a reply takes at most 1,500 characters, a note to an author 1,200,
  a review request 900, a correction 1,200; a listing's fields are the site's to limit.
- **The platforms** (`PLATFORMS` in the same file): well-known forums and Q&A sites
  (`thread`), directories and review sites (`listing`), and the sites that get no draft
  (`never`: encyclopedias, whose conflict-of-interest rules forbid it, and video and
  social sites). A site not listed is `unknown` until the run reads it.
- `pageCandidates` — the report suggests at most 3 pages worth adding a week, and none
  where none passes the bar.
- `pageQuietWeeks` — a page live 8 weeks whose searches showed nothing, and that no
  assistant names the product for or cites, is flagged in the report.
- `questionCount` — a set holds 5 to 40 questions.
- `backfillWeeks` — a first run fetches the last 12 complete weeks of search data.
- `searchLagDays` — a week's search data counts as final 3 days after the week ends.
- `searchRowLimit` — rows per Search Console call, its maximum of 25,000; more are paged.
- `indexMaxPages` — `index-status` inspects at most 500 pages a run (Google allows 2,000
  inspections a day per property).
- `maxAnswersPerWeek` — the AI check refuses a week of more than 200 answers.
- `maxSearchesPerAnswer` — Claude may search 5 times for one answer.
- `inflectingLanguages` — the languages whose names change their ending (Czech, Slovak,
  Polish, the other Slavic languages, the Baltic ones, Finnish, Estonian, Hungarian,
  Turkish): in these, a product's or competitor's name followed by up to four more
  letters counts as the name.
- `postsPath` — where the social post drafts go, under the state folder, outside git:
  `posts`.
- `maxPostsPerWeek` — `posts write` refuses a fourth draft in one ISO week, over every
  network. A ceiling, never a target.
- `maxNewsPostsPerWeek` — the news posts of one ISO week are about 1 watch-list item at
  most (on as many networks as the settings name).
- `postArticleWeeks` — `posts due` offers a page written or refreshed in the last 8
  weeks; an older one gets a post only where the owner asks.
- `postMaxHashtags` — a post holds 3 hashtags at most.
- **The social networks** (`SOCIAL_NETWORKS` in the same file) and **the post kinds**
  (`POST_KINDS`): above, „The social post drafts". The longest post each takes, as
  Buffer's guide gave them on 2026-12-20: LinkedIn 3,000 characters (a link counts as
  24), X 280 (the free tier; a link counts as 23), Bluesky 300, Threads 500, Mastodon
  500 (the default; a link counts as 23), Facebook 5,000.
- **The schedulers** (`SCHEDULERS` in the same file): Buffer alone, through its GraphQL
  API (`https://api.buffer.com`) with the owner's key as a bearer token, as its
  reference gave it on 2026-12-21. Above, `scheduler`.
- `competitorsPath` — where the competitor records go: `discovery/competitors/<slug>.md`.
- `maxCompetitorRecords` — `competitors write` refuses a record for a fourth competitor.
- `competitorLineMaxDays` — a comparison may rest on a competitor line read at most 90
  days before; older, the page needs a refresh.
- `maxComparisons` — `brief write` refuses a second comparison brief over
  `newPagesWeeks` weeks; it counts within `maxNewPages`.
- `comparisonMinRows` — a comparison holds at least 3 rows.
- **The competitor record's sections** (`COMPETITOR_SECTIONS` in the same file) and
  **the comparison kinds** (`COMPARISON_KINDS`): above, „The competitor records" and
  „Comparison pages".
- `tuningPath` — where the tuning briefs go: `discovery/tuning/<page>-<date>.md`.
- `maxTuningPerWeek` — `tune write` refuses a fourth tuning brief in one ISO week, and
  `tune save` more picks than the week has left.
- `tuneRepeatWeeks` — a page is tuned once in 8 weeks.
- `tuneWeeks` — a title is judged over the last 4 final search weeks, a fix over the 4
  weeks before it went live and the 4 after, and a refresh or retire not live 4 weeks
  after it was written needs the owner.
- `tuneMinImpressions` — a page shown fewer than 100 times over those weeks gets no
  title signal.
- `tuneMaxPosition` — nor one whose average place is past 10.
- `tuneClickShare` — a page clicked at less than half its peers' rate is seen but not
  clicked.
- `titleMaxChars`, `descriptionMaxChars` — a suggested title takes at most 60
  characters, a description 160: about what Google shows.
- `maxLinksPerBrief` — a tuning brief adds 5 links at most.
- `maxEditsPerUpdate` — an update holds 5 edits at most; more is a page to rewrite
  from a brief.
- `tuneNoiseClicks` — a change of fewer than 10 clicks between the weeks before a fix and
  after is noise.
- **The tuning kinds** (`TUNING_KINDS` in the same file): above, „The tuning briefs".
- `changelogPath` — where the changelog entries go: `discovery/changelog/<release>.md`.
- `maxArticles` — `brief write` refuses a second article about an app change over
  `newPagesWeeks` weeks; it counts within `maxNewPages`.
- `maxChangesPerEntry` — a changelog entry holds 8 changes at most.
- `changeStartWeeks` — with no version tags and no entry yet, the first entry covers
  the last 4 ended weeks.
- `changeMaxCommits` — `changes` lists the newest 60 commits of a release, and how many
  more there are.
- `changeDiffChars` — it shows 4,000 characters of a commit's diff at most.
- `screenshotsPath` — where screenshots wait for their branch, under the state folder,
  outside git: `screenshots/<slug>/`.
- `maxScreenshots` — an article shows 6 screenshots at most.
- `screenshotSize` — a screenshot is taken in a window of 1280 by 800 CSS pixels, at
  twice the density.
- `browserTimeoutSeconds` — the browser may take 30 seconds to start, and a page as
  long to load or to show an element a step waits for.
- `researchPath` — where the research protocols go: `discovery/research/<slug>.md`.
- `maxResearch` — `research protocol` refuses a second piece begun over `newPagesWeeks`
  weeks; it counts within `maxNewPages`. A ceiling, never a target.
- `maxExplainers` — `research protocol` refuses a second explainer begun over
  `newPagesWeeks` weeks; explainers count within `maxNewPages`, not within
  `maxResearch`. A ceiling, never a target.
- `researchMaxSteps` — a protocol holds 80 steps at most, pages read included.
- `researchMaxReads` — a protocol reads 60 public pages at most.
- `researchLimits` — a protocol runs 20 steps at most, each stopped after 30 minutes,
  and $10 of model calls the plugin makes itself; a protocol may set less.
- **The research kinds** (`RESEARCH_KINDS` in the same file), **the sample kinds**
  (`SAMPLE_KINDS`) and **the record kinds** (`RECORD_KINDS`): above, „The research
  protocols".
- `researchRunsPath` — where a piece's runs go, under the state folder, outside git:
  `research/<slug>/attempt-<n>/` (the record `run.json`, the work folder, each step's
  output, the screenshots).
- `researchOutputChars` — the run log keeps the last 4,000 characters of a step's
  output and of its errors.
- `researchFilesMaxBytes` — a research piece's branch carries at most 5 MB of what its
  steps made, smallest files first; the rest stay out, and its run record names them.
- `researchMaxTokens` — a model a research step asks may answer with 16,000 tokens at
  most.
- `modelPrices` — what a research step's model call costs, in dollars per million
  tokens, for each assistant's default model, as its maker's pages gave them on
  2026-12-20: `gpt-5.5` $5 in and $30 out, `claude-sonnet-5-5` $2 and $10,
  `gemini-3.5-flash` $1.50 and $9. Perplexity has none.
  `DISCOVERY_HARNESS_PRICE_<ASSISTANT>="<input>,<output>"` sets one for another model or
  for Perplexity; with no price known, the step does not run, since its cost could not
  be counted.
- `nativeExamplesPath` — where the native examples go: `discovery/native/<language>.md`.
- `nativeStatePath` — where the native reader's calibration is kept, under the state
  folder: `native/calibration-<language>.json`.
- `nativeCheck` — the blind native reader: it reads with `claude-opus-5-5`; a flagged
  line gets 3 runs in all, and a majority decides; one read sends at most 300 calls, 8 at
  once, each allowed 180 seconds; a paragraph of 3 sentences or more is read for its
  rhythm; it is calibrated on 20 native sentences and 8 native passages; the examples
  hold 12 passages or more from 3 sites or more, each passage 40 characters or more.
  `native-check --model` reads with another model.
- `requestTimeoutSeconds` — one API call may take 120 seconds.
- `report` — the report's lists: 15 top searches, 8 movers (a move counts from 10
  impressions and 10% of last week's), "seen often, rarely clicked" from 50 impressions
  at a click rate of 1% or less, 10 sites cited instead, and 2 answers as the noise
  between two weeks.
- `watchPath` — where the watch list goes: `discovery/watch.md`.
- `watchMaxSources` — a watch list holds 25 sources at most.
- `watchStatePath` — what the sources showed before, under the state folder: `watch/seen.json`.
- `watchSeenKeep` — 500 addresses kept as seen per source.
- `watchItemsPerSource` — 20 new items a source gives a week at most.
- `watchItemReads` — `watch check` reads the pages of 10 new items a week at most.
- `watchUrgentDays` — an item setting a date 60 days ahead or fewer is urgent.
- **The models** (`ASSISTANTS` in the same file): `gpt-5.5` for ChatGPT, `sonar` for
  Perplexity, `claude-sonnet-5-5` for Claude, `gemini-3.5-flash` for Gemini, each with web
  search on. `DISCOVERY_HARNESS_MODEL_<ASSISTANT>` in the environment
  (`DISCOVERY_HARNESS_MODEL_CHATGPT`, …) asks with another; an assistant that no longer
  offers a model fails that week's answers with a message naming the variable.

## The commands

The owner starts the skill; the skill calls `discovery-harness <command>`. No command
prompts on a terminal, and none is meant for the owner to type.

- `discovery-harness doctor` — the machine's prerequisites and the secrets, one line
  each with what the run loses without it; makes the empty key file.
- `discovery-harness setup --dry-run --json` / `setup --yes [--set <key>=<value>]…` —
  the settings file, as „The settings file" says.
- `discovery-harness config show [--json]` — the check, then the settings resolved: the
  project's folders (`projectRoot`, `mainTree`, `stateDir`, `historyDir`,
  `userStateDir`), `questionsPath`, `searchConsoleKey` (its state and the service
  account's address, never the key), `keysSet` (`true` or `false` per assistant),
  `scheduler` and `schedulerKeysSet` (`true` or `false` per scheduler), and `defaults`; a warning where there is no product record yet.
- `discovery-harness docs path <name>` — a plugin doc's absolute path.
- `discovery-harness help` — every tool; `discovery-harness <tool> --help` — one tool's
  usage.
- The tools: `history`, `search-data`, `index-status`, `product`, `questions`,
  `ai-check`, `rescore`, `gaps`, `brief`, `brief-check`, `places`, `facts`, `mention`,
  `posts`, `competitors`, `tune`, `changes`, `research`, `watch`, `native-check`,
  `preview`, `report`.
- `discovery-harness preview [--json]` — a dry run of the choice of pages, writing
  nothing and asking no assistant: what `/discovery-harness:preview` judges the topics
  from (the settings, or what setup would work out where there are none; the product
  record; the questions with their newest AI evidence; the searches; the site's pages;
  the briefs, research protocols, competitors and watch list; the ceiling and the bar)
  and what a real run's new page waits on now.

## What a project may rely on

A project's own files may name what this section lists, and nothing else of the plugin.
Nothing here is renamed, removed or given another meaning except in a release whose
tag's first number moves, with a section of the README, „Upgrading from <N>.x", naming
each old name and its new one. An addition joins the list in the same commit.
`tests/interface.test.mjs` fails when this list and the plugin disagree.

- **The skills:** `/discovery-harness:weekly` and `/discovery-harness:preview`, neither
  of which takes arguments.
- **The commands**, each with the options its `--help` prints: `setup`, `config`,
  `docs`, `doctor`, `help`; and the tools `history`, `search-data`, `index-status`,
  `product`, `questions`, `ai-check`, `rescore`, `gaps`, `brief`, `brief-check`,
  `places`, `facts`, `mention`, `posts`, `competitors`, `tune`, `changes`, `research`,
  `watch`, `native-check`, `preview`, `report`.
- **The docs**, by the names `discovery-harness docs path <name>` takes: `preview`,
  `settings`, `weekly`.
- **The settings file**, `discovery-harness.json`, version 1, written by `setup` alone.
- **The question set's form** (above, „The question set"), the product record's
  (above, „The product record"), a page brief's (above, „The page briefs", comparison
  pages, articles about an app change and research pieces included), a mention draft's (above, „The
  mention drafts"), a competitor record's (above, „The competitor records"), a tuning
  brief's (above, „The tuning briefs"), a changelog entry's (above, „The changelog
  entries"), a research protocol's (above, „The research protocols"), the watch
  list's (above, „The watch list"), a social post draft's (above, „The social post
  drafts") and the native examples' (above, „The native examples").
- **The history's files** and the fields named above (above, „The history").
