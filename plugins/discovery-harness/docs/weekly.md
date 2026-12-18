# The weekly run

What `/discovery-harness:weekly` does, step by step. The skill reads this doc whole
before its first command. Every command below is `discovery-harness <command>`, run from
the site's project; each prints its usage with `--help`. The settings, the history and
the secrets are described in `settings` (`discovery-harness docs path settings`).

A run is one of two kinds, and step 0 says which:

- **The first run** sets the project up (steps 1 to 8) and takes the baseline. It may
  ask the owner questions.
- **A later run** (steps 9 to 11) measures what is due and reports. It asks the owner
  nothing. When something broke, it says what, in the report and in its last message,
  and does what it still can.

A run started by a scheduled task is a later run, whoever started it; where a scheduled
run finds the project not set up, it stops and says that the owner should type
`/discovery-harness:weekly` once.

## 0 — Which run

Run `discovery-harness config show --json`.

- Exit 3 (no settings file): the first run. Go to step 1.
- Exit 0: a later run, unless the question set is missing (`questionsPath` does not
  exist), in which case go to step 5 and on from there. Go to step 9 otherwise.
- Any other exit: it printed what is wrong. Where the settings are invalid, go to step
  1: setup writes them again.

## 1 — The machine, and the product record

Run `discovery-harness doctor`. It makes the owner's key file where there is none.

- A `MISS` line on node or git stops the run: say what is missing in one line each and
  how it is put right, and stop.
- `LESS` lines are what steps 2 to 4 settle.

Run `discovery-harness product show`. Where it says "no product record yet", step 3a
writes it; the buyer questions and the page briefs rest on it alone.

## 2 — Search Console

Skip this step where doctor's `search console` line is `ok`.

First ask the owner (AskUserQuestion) whether the site is live at a public address:
"Not yet" or "Yes" (the owner gives the address in "Other"). Where it is not, skip the
rest of this step: the settings record no address, and the weekly run measures the AI
answers alone until the owner says the site is live (step 10). The AI check before
launch is a useful baseline: it shows who the assistants name today.

Search Console is Google's record of how the site shows in its results. The plugin reads
it through a Google service account: a robot user with a key file, which the owner makes
once and adds to the site's property as a restricted user. Tell the owner, in plain
words, why (the searches the site shows for, the clicks, and which pages Google left
out), then give them these steps one at a time, waiting for each:

1. In the Google Cloud console (console.cloud.google.com), pick or create a project for
   the site.
2. Under "APIs & Services", then "Library", turn on the **Google Search Console API**.
3. Under "IAM & Admin", then "Service accounts", create a service account. It needs no
   role.
4. Open it, then "Keys", "Add key", "Create new key", JSON. The browser saves a file.
5. Ask the owner for the saved file's name (AskUserQuestion, with "It is in Downloads"
   and "I'll say where" as options). Move it, without opening or reading it, to the
   `search console` path doctor names, and make it readable by its owner alone
   (`chmod 600`). Run doctor again: its line now names the service account's address.
6. In Search Console (search.google.com/search-console), open the site's property, then
   "Settings", "Users and permissions", "Add user": the address doctor printed, with
   "Restricted" permission.

Then run `discovery-harness search-data --properties`. Where it lists the property, the
connection works. Where Google refuses, say what it said in plain words and repeat the
step it points to. Where the owner's organization forbids service-account keys (step 4
fails with a policy message), say that this version of the plugin can then measure only
the AI answers, and go on without Search Console.

## 3 — The AI assistants' keys

Skip this step where doctor's four `key …` lines are `ok`.

Tell the owner which assistants the weekly check can ask (ChatGPT, Perplexity, Claude,
Gemini), that each needs an API key from its maker, and roughly what a week costs
(about 25 questions to four assistants: a dollar or a few). Name the key file doctor
printed and ask the owner to paste each key there after its `=`, then to say when it is
done (AskUserQuestion: "Done", "Skip the assistants for now"). Run doctor again and say
which assistants will be asked. An assistant without a key is simply left out.

## 3a — The product record

Skip this step where the record exists.

The record says what the product does and for whom; the buyer questions are drafted
from it alone. Run `discovery-harness product sources`: it prints the repository's
README, its manifest's name and description, the docs by name, and the shape a record
takes. Read the docs it names that describe the product (a file of product facts, a
pitch, a pricing page's source, an app's own help), then draft the record:

- **name**: the product as buyers know it;
- **paragraph**: what it is and who it is for, in three to five sentences;
- **does**: what it does today, one line each, as a buyer would say it; nothing
  planned, nothing the repository does not show;
- **never**: what a buyer might expect and it does not do;
- **buyers**: each kind of buyer, their situation and what they use today, and their
  market (two letters: `us`, `cz`, `gb`).

Show the owner the draft in one message, then ask (AskUserQuestion): "Use it as it
is" or "Change something" (they say what in "Other" or a follow-up). Apply what they
say, then write it: `discovery-harness product write < <the JSON object>`. It refuses a
record too thin to draft from, naming each gap. The file it writes is committed in
step 8.

## 4 — The settings

Run `discovery-harness setup --dry-run --json`. Its `ask` list holds what it could not
settle:

- `siteRoot`: several folders hold a website (each has a web framework's config). Ask
  which one is the product's site, with the folders as options.
- `property`: the service account sees several properties, or none. Ask which, with the
  properties as options; where there are none, go back to step 2's sixth item.
- `market`: the product record's buyers are in several markets. Ask which country the
  buyers asked about live in, with those as options.
- `product`: the product record is missing: step 3a.
- `language`: neither the site's pages nor the live homepage declare a language. Ask,
  with the language the product's own copy is written in as the first option.
- `appRoot`: several folders hold an app's source. Ask which one is the product's app,
  with the folders as options. Where setup found none and the app lives in a repository
  of its own on this machine, ask where (its folder, in "Other") and set it with
  `--set appRoot=<path from the project root>`; where the product has no app of its own,
  leave it `null`.
- `appUrl`: the address given is the production app. Screenshots are never taken there,
  since its screens show customers' data: ask for the address of a copy with demo data
  (on this machine, or staging).

Then `discovery-harness setup --yes` with a `--set <key>=<value>` for each answer, and
`--set siteUrl=<address>` where the owner gave one in step 2 and Search Console gave
none. Where the product has an app on a domain of its own, add it with
`--set domains=<site domain>,<app domain>`: a cited source there cites the product.
Where the site's source is in a folder setup did not find (no framework config), add
`--set siteRoot=<folder>`: the report then lists the site's changes, and the page
suggestions read its pages before launch. It writes
`discovery-harness.json` at the project root; it is committed in step 8.

## 5 — The search data

Where Search Console is connected, run `discovery-harness search-data` (it does nothing
for a site not live yet). On a first run it
fetches the last twelve complete weeks, so the first report shows a trend and the
question set can start from real searches.

## 6 — The question set

The question set is the 20 to 30 buyer questions the AI check asks every week
(`settings` → „The question set"). Skip this step where the set exists and
`discovery-harness questions check` passes.

Run `discovery-harness questions sources`. It prints the product's name, the language
and country the buyers ask in, every section of the product record and its buyers,
the searches the site shows for most (none before it is live), the kinds a question can
be, and how many a set may hold. Draft the set from it:

- Write each question in the buyers' `language`, as a buyer in that `market` would type
  it to an assistant, in the buyer's words,
  about their problem, not about the product: "How do I invoice an agency per word with
  a minimum fee?", not "Which tool applies minimum fees automatically?".
- Mix the kinds: about a third `problem`, a third `category` ("what's the best … for …"),
  then `alternative` ("what can I use instead of …"), `comparison` (between kinds of
  tools or named competitors, never the product), and two or three `brand` questions,
  the only ones that name the product.
- Turn the strongest real searches into the questions behind them.
- Ask only what the facts say the product is for. No question rests on a capability the
  facts do not list.

Show the owner the draft, grouped by kind, in one message (in the buyers' language, with
a short English gloss after each question where the owner writes to you in English), then ask (AskUserQuestion):
"Use these questions?", with "Use them as they are" and "Drop or change some" (the owner
says which in "Other" or a follow-up). Apply what they say, then write the set:

```
discovery-harness questions write < <a JSON list of {"kind", "text"}>
```

It keeps the id of every question already in the set and refuses a set with problems,
naming each. The file it writes is committed in step 8.

## 7 — The baseline

Run `discovery-harness index-status` (where Search Console is connected), then
`discovery-harness ai-check`.

Then settle the competitors, where the settings list none. Read this week's stored
answers (the `answers` folder of this week under `historyDir` from config show) and
list the products they name in place of this one. Ask the owner (AskUserQuestion,
multiSelect) which to watch, the four named most as options; "Other" takes more. Find
each one's own domain in the answers' cited sources where it is there. Where the
answers name the product in another spelling, add that as an alias. Then
`discovery-harness setup --yes --set competitors=<Name=domain;…> [--set aliases=…]` and
`discovery-harness rescore`, which counts them in the answers already stored.

Then write a **competitor record** for each one chosen, up to the three a project
keeps (`settings` → „The competitor records"); where more are watched, the ones named
most first. Read the competitor's own home, features and pricing pages (WebFetch)
today, and write down, each as one line in plain words with the page it is on and
today's date: what it is, what it offers, what it plainly does not offer where a page
says so, its prices, and who it is for. Nothing from an AI answer, from memory or
from the product record; no quote, and a rating only from the site that shows it. Then
`discovery-harness competitors write --fetch < <the JSON>`; it refuses a record that
breaks a rule, naming each. Fix and write again. The records are committed in step 8.

The first report (step 11) sets the baseline: every later week is compared with this
one.

## 8 — Keep it, and make it weekly

The settings file, the question set, the product record and the competitor records belong in the repository, so a change to any of them shows in its history; the
measurement history stays out of git. Ask the owner (AskUserQuestion): "Commit the new
files now, on the branch you're on" or "Leave them for me". On yes, commit those files
alone, with a message that says what they are.

Offer to run this every week (AskUserQuestion: "Every Thursday morning", "I'll type it
myself"). Thursday, because Google's numbers for a week are final three days after it
ends. Where the session has a scheduled-tasks tool, make a weekly task that runs
`/discovery-harness:weekly` in this project; otherwise say that this session cannot make
one and that the owner types the command weekly.

Then go to step 10a.

## 9 — What is due

Run `discovery-harness doctor`, then `discovery-harness history --json`.

- A key that was set and no longer is, or a Search Console key file gone: note it for
  the report's message, and go on with the rest.
- `searchDue`: run `discovery-harness search-data`.
- `indexDue`: run `discovery-harness index-status`.
- `aiDue`: run `discovery-harness ai-check`. Where it reports failed answers, run it once
  more: it asks only those again.
- Always: `discovery-harness mention check`. It fetches the posts the owner made on
  other sites and does nothing where there are none.
- `competitorsDue`: run `discovery-harness competitors check`. It reads every page the
  competitor records rest on; step 10d brings what changed up to date.
- `changesDue`: run `discovery-harness changes` (step 10f reads what it printed).
- Always: `discovery-harness tune check`. It reads the site for each fix a tuning brief
  asked for (the new title, the links, the redirect, a refresh's branch merged) and does
  nothing where there are none.

A command that fails: say what it said, in plain words, in the last message, and go on
with the next one.

## 10 — Requests the owner made

Where the owner's message asked for something besides the weekly run:

- **Change the questions**: steps 6's draft and write, with the current set as the
  start; a changed set raises its version, and the report compares weeks of one
  version.
- **Watch other competitors**: step 7's competitors part, then `discovery-harness
  rescore`, and a record for each new one (step 7's last paragraph). `discovery-harness
  competitors named` lists the products the answers name and cite a site of their own
  for that nobody watches: offer those.
- **Write a comparison page** ("compare us with Ledgerly"): step 10b, as a comparison.
- **Change what the product record says**: step 3a's draft and write, from the record
  as it stands.
- **The site is live now**: step 2 from its second paragraph, then step 4 with
  `--set siteUrl=<address>`; search data and index status start that week.
- **Set something up again**: the step it belongs to.

- **Write a suggested page** ("write the first one", "write the page about minimum
  fees"): step 10b for the candidates they name.
- **A mention was posted** ("I posted the forum reply, here's the link"): find its
  draft in `discovery-harness mention list`, then `discovery-harness mention posted
  <slug> --url <the address they gave>`.
- **Drop a mention** ("I won't post that one", "the thread is closed"): `discovery-harness
  mention dropped <slug> --why <their reason, in a few words>`.
- **Draft the mentions** a scheduled run picked: step 10c from its third item.
- **Refresh a comparison page**: step 10d for that page.
- **Fix a page** ("write the title fix", "retire the about page", "suggest fixes"): step
  10e, from its third item for the picks they name, or from its first for new ones.
- **Write about an app change** ("write the changelog for 1.4", "write an article about
  the rush fee"): step 10f, from its second item for the releases they name.
- **Drop a fix** ("I won't merge the title change"): tell the owner they delete its
  branch, `discovery/tune-<slug>`; the brief stays in the working tree until they do,
  and the page may be tuned again `tuneRepeatWeeks` weeks after it was written.

A changed settings file or question set is committed as in step 8, with the owner's
yes. A scheduled run changes neither.

## 10a — Pages worth adding

Skip this step where `history --json` said `candidatesDue: false`, unless the owner asked
for new suggestions.

Run `discovery-harness gaps`. It prints, as JSON, the evidence a candidate rests on:
each question of the set with this week's AI evidence (the assistants that answered
without naming the product, the competitors named, the sites cited instead), the
newest search week's searches with the page Google showed for each (`onHomepage`: no
page answers it), the site's pages with their titles and headings, the briefs already
written, and how many briefs this week still takes.

Judge each question, and each strong search without a question behind it:

- **Is it answered already?** Where a page's title or heading answers it, it is no gap,
  however weak that page's numbers: that page is part 5's to tune, not a new one.
- **Does it matter?** The stronger the evidence, the higher it ranks: assistants that
  answer without naming the product, impressions of the searches behind it, the
  homepage showing for it at a low place.
- **What only this product can say?** Find the line of the product record that answers the question as no competitor's page could. No such line: drop
  the question.
- **A comparison page?** `gaps` gives, per watched competitor, the questions whose
  answers name it and not the product, the searches that hold its name, its record and
  the comparisons written. Where a `comparison` or `alternative` question, or a search
  with a competitor's name, is answered by naming that competitor without the product,
  a comparison page may be the candidate: `vs` where buyers weigh the two,
  `alternatives` where they look for something instead of it. One a week at most
  (`cap.comparisons`), and only for a competitor whose record has lines on what the
  buyers weigh; a competitor without a record gets one first (step 7's last paragraph)
  when the owner chooses the page.

Save at most three, strongest first, with `discovery-harness gaps save`, a JSON list of
`{"questionId", "question", "route", "evidence", "unique"}`, and for a comparison page
`"competitor"` and `"comparison"` (`vs` or `alternatives`): `evidence` one line in plain
words ("3 of 4 assistants answer without naming Wordbill; the homepage shows for 'how to
invoice a translation agency' at 11"), `unique` the fact's line, `route` a short path
under the site's articles or guides, in the site's language. A question asked in the
question set keeps its id; a search without a question takes `null`.

Where the owner typed this command themselves (a scheduled run never asks), show the
candidates in one message and ask (AskUserQuestion, multiSelect, one option each):
"Which pages should I write?", with "None this week" last. Step 10b writes those
chosen, at most two a week (`brief write` refuses more). A scheduled run stops here: the
report lists the candidates, and the owner picks the next time they type the command.

## 10b — Write a page

For each page the owner chose:

1. **Draft the brief** in the buyers' language, from the product record, its buyers and
   the candidate's evidence. Every claim names its basis: a section of the record, or an
   outside source you read today, with its address and
   today's date. Use an outside source only for what the record cannot say (how agencies
   pay, what a regulation requires), and read it before you cite it. No number, rating,
   review or quote that is not in the record or a source. "What only <product> can say"
   holds the candidate's `unique` line at least. "What the page must not say" holds the
   record's "never does" lines that touch the question. Links: the site's pages that
   answer the next question a reader has, and the pages that should point here.
   For a **comparison page**, the brief also holds `"compare"` (`settings` → „Comparison
   pages"): at least three rows of what a buyer of this product weighs, each with the
   product's side from its record and the competitor's side copied from a line of the
   competitor's record, text, page and date as they stand there. Where a line is older
   than `competitorLineMaxDays`, or the newest check found it changed, read its page
   again and write the record first. Mark who is ahead in each row as it is; at least
   one row has the competitor ahead (its prices, what it offers that the product's
   „never does" lines rule out), or `noRowAhead` says why none does. No ranking word
   („best", „cheapest") that no sourced line says.
2. **Write it** with `discovery-harness brief write < <the JSON>`; it refuses a brief
   that breaks a rule, naming each problem. Then `discovery-harness brief-check <slug>
   --fetch`: every source must answer and hold its numbers. Fix and write again where
   either fails.
3. **Draft the page's text** in Markdown, in the buyers' language, from the brief alone:
   its claims, nothing more. It is the text of the page, not its design: no layout, no
   markup, no structured data. Save it outside the repository (the session's scratch
   folder), then run `discovery-harness brief draft-branch <slug> --draft <that file>`.
   It checks the text against the brief and puts the brief and the draft on the branch
   `discovery/page-<slug>`, without touching the owner's checkout. A comparison page's
   text says when the competitor's pages were read („Ledgerly's prices as its pricing
   page showed them on 17 December 2026"), next to what it says of them, and gives
   each row both sides as fairly as the brief does.
4. **Tell the owner** where each page is waiting: the branch's name, that whoever builds
   the site turns the draft into the page, and that nothing reaches the site until they
   merge it. Once the page is live at its route, the report tracks it. Where the built
   page's text differs from the draft, `discovery-harness brief-check <slug> --page
   <its text>` says whether it still keeps to the brief.

## 10c — Mentions on other sites

Skip this step where `history --json` said `placesDue: false`, unless the owner asked for
new drafts. The plugin never posts: every draft is the owner's to post or drop.

1. Run `discovery-harness places`. It prints, as JSON, the pages the assistants cited
   over the last weeks when they answered without naming the product, most cited first:
   each one's address (or only its site, where the assistant cited through a redirect),
   its kind from the table of well-known platforms, the assistants and questions behind
   it, its drafts, when its site takes another draft; with the week's cap and the drafts
   still waiting for the owner.
2. **Pick** at most the cap's `max` less `writtenThisWeek`, strongest first. For each
   place, read the page (WebFetch) and decide what it is: a thread (forum, Q&A), a
   listing page (directory, review site, "alternatives to"), an article that lists
   tools, or none of these (a competitor's page under another name, a news story, a page
   behind a login): leave those out. A place with only its site (no page address) is
   a listing at most: find the site's page for the product's category. Then read the
   place's rules (a forum's posting rules, a directory's listing terms, a review site's
   guidelines for vendors). Where they forbid a maker posting, run `discovery-harness
   places skip <address> --why <what they say>` and take the next place. A
   `review-request` is picked only for a review site the answers cite that lists the
   product already with few reviews; it goes to the owner's customers, never to the
   site. Save the picks: `discovery-harness places save`, a JSON list of `{"url",
   "kind", "evidence"}`, `evidence` one line in plain words ("ChatGPT and Claude cite
   this thread for the minimum-fee question without naming Wordbill"). A scheduled run
   stops here: the report lists the picks, and the next run the owner types drafts them.
3. **Draft** each pick, in the buyers' language, from the product record and the page:
   - a `reply` answers the thread's question in its own right, as the most useful reply
     there would; the product is one sentence at the end, after the disclosure ("I make
     Wordbill."), and only where it answers the question;
   - a `listing` fills the fields the site's form asks for, from the record alone;
   - a `pitch` is a short note to the article's author: what the product is, the one or
     two facts that fit it to their list, and the disclosure; no request for a link;
   - a `review-request` asks the owner's customers for an honest review on that site,
     and offers nothing for it.
   Every claim names its basis, as in a page brief: a section of the product record, or a
   page read today with its address and date. No number, rating, review or quote that is
   not in one. The record's "never does" lines that touch the place go in `mustNot`.
   Write it with `discovery-harness mention write < <the JSON>` (`settings` → „The
   mention drafts" gives its form); it refuses a draft that breaks a rule, naming each
   problem. Fix and write again.
4. **Tell the owner** in one message: for each draft, where it goes (the address), why
   (its evidence), and the text to post, as `discovery-harness mention show <slug>`
   prints it, so they can copy it. Say that they post it themselves, under their own
   account, and that they tell the next run where they posted it, or that they dropped it.

## 10d — Competitors brought up to date

Skip this step on a scheduled run (the report lists what changed), and where neither
`discovery-harness competitors show --json` has a line `changed`, `gone` or older than
its `lineMaxDays`, nor `discovery-harness brief list --json` a comparison that needs a
refresh.

1. **The records.** For each line that changed, is gone or grew old, read its page
   again (WebFetch). Write what the page says now, with today's date; where the page is
   gone, find where the competitor's site says it now, or leave the line out. Then
   `discovery-harness competitors write --fetch` with the whole record, as in step 7.
2. **The comparison pages.** For each comparison `brief list --json` marks as needing
   a refresh, draft the brief again from the record as it now stands (step 10b, first
   item): the rows whose lines changed take the new lines and their dates, and who is
   ahead is judged again. Write it with `discovery-harness brief write --refresh`, check
   it with `brief-check <slug> --fetch`, draft the page's text again, and
   `discovery-harness brief draft-branch <slug> --draft <file> --refresh`. A refresh is
   no new page, so no cap counts it.
3. **Tell the owner** in one line per page: what changed at the competitor, and the
   branch where the refreshed page waits for them to merge.

## 10e — Pages worth a fix

Skip this step where `history --json` said `tuningDue: false`, unless the owner asked
for fixes. The plugin never changes a page: each fix leaves as a tuning brief on a
branch (`settings` → „The tuning briefs").

1. Run `discovery-harness tune --fetch`. It prints, as JSON, every page of the site
   with its title, description, links in and out, its numbers in Google over the last
   weeks, the searches it shows for, its page brief, when it was last tuned, and its
   **signals**: `title` (seen but rarely clicked, against the site's own pages),
   `links` (no page links to it; a link its brief asked for is missing), `refresh` (a
   page brief whose facts, sources or question no longer hold, or that moved nothing),
   `retire` (moved nothing, or its question was retired). Its `comparisons` are step
   10d's, not this step's.
2. **Pick** at most `cap.max` less `cap.writtenThisWeek`, strongest first: a title
   whose page is shown most, a refresh whose page says what no longer holds, then links
   and retires. For a page with both a `refresh` and a `retire` signal: refresh where
   the question still has buyers (searches the page shows for, assistants answering it
   without the product), retire where it has none or another page answers it better.
   A `links` pick may also join two pages the run judges answer one reader's next
   question (one buyer question leading to the next, or Google showing one page for a
   search the other answers), with no signal behind it. Save the picks:
   `discovery-harness tune save`, a JSON list of `{"route", "kind"}`. A scheduled run
   stops here: the report lists the picks, and the next run the owner types writes them.
   Where the owner typed the command, show the picks in one message with their why and
   ask (AskUserQuestion, multiSelect, one option each): "Which fixes should I write?",
   with "None this week" last.
3. **Write** each fix chosen, in the buyers' language, with `discovery-harness tune
   write < <the JSON>` (`settings` → „The tuning briefs" gives its form); it refuses a
   brief that breaks a rule, naming each problem. Fix and write again.
   - a **title**: read the page (WebFetch) today. The new title holds the words of the
     search it shows for most, says what the page answers as a buyer would search it,
     and claims nothing the product record or the page does not; the description says
     what the reader gets from the page. Each claim names its basis: a section of the
     record, or `"page"` with today's date for what the page itself says;
   - **links**: for each, the page to link from, a few words of that page's own text
     to link, the page to link to, and why a reader there wants it, in plain words with
     no number;
   - a **retire**: the page of the site that now answers the retired page's question
     best (the homepage where none does), and why;
   - a **refresh**: write the page brief again first (step 10b, first item, from the
     record as it now stands), with `discovery-harness brief write --refresh`, check it
     with `brief-check <slug> --fetch`, and draft the page's text again from it into the
     session's scratch folder.
   Then `discovery-harness tune draft-branch <slug>` (for a refresh, with `--draft
   <that file>`): it puts the tuning brief, and for a refresh the page brief and its
   new text, on `discovery/tune-<slug>`, without touching the owner's checkout.
4. **Tell the owner** in one line per fix: what changes on which page and why, and the
   branch where it waits. Whoever builds the site makes the change once they merge it;
   the report then sets the page's numbers before the fix against those after.

## 10f — The app's changes

Skip this step where `history --json` said `changesDue: false` (done this week, or no
app source set), unless the owner asked to write about an app change. Nothing is
published: each changelog entry and article leaves on a branch (`settings` → „The
changelog entries", „Articles about an app change").

1. Read what `discovery-harness changes` printed: each release with no entry yet, and
   its commits with their diffs. A scheduled run that has no evidence yet runs it.
   Where it lists no release, skip the rest of this step.
2. **Pick**, per release, the commits a buyer could see or use: a new or removed
   feature, a changed limit, price or plan, a new language, format or integration, a
   fix to something a buyer met. Read each commit's diff and the words it adds, not its
   message alone. Never a commit that changes only tests, dependencies, tooling or
   docs, or a refactor a buyer cannot tell apart; `internal: true` marks those. At most
   `cap.maxChangesPerEntry` a release. A release with none gets no entry. Then pick at
   most `cap.articles` less `cap.articlesThisWeek` changes for an article: one that
   answers a question of the set, or lets the site say something only this product can
   say, and that the screens show. Save the picks: `discovery-harness changes save`, a
   JSON list of `{"release", "notable": [commits], "article": <commit> | null}`. A
   scheduled run stops here: the report lists the releases, and the next run the owner
   types writes them. Where the owner typed the command, show each release's picks in
   one message, a line each in plain words, and ask (AskUserQuestion, one question a
   release, multiSelect, one option per change): "Which of these changes should the
   changelog for <release> say?", with "None of them" last; then, where an article was
   picked, "Write an article about <the change>, with screenshots of the app?" ("Yes",
   "No").
3. **Write the entry** for each release with changes chosen, in the buyers' language,
   one line a change: what a buyer can now do or will notice, never how the code does
   it, with no number its commits do not hold. `discovery-harness changes write <
   <the JSON>` (`{"release", "changes": [{"text", "commits", "fact"}]}`); it refuses an
   entry that breaks a rule, naming each problem. Fix and write again. Then
   `discovery-harness changes draft-branch <release slug>`.
4. **An article**, where the owner said yes:
   - Where the change alters what the product does, write it into the product record
     first (step 3a's write, from the record as it stands, with the owner's yes): the
     article's "What only …" rests on the record, never on a commit.
   - Draft the brief as step 10b does, with `"change"`: the release, its claims (each
     on the commit and its date, as `changes` printed them), and the screenshots, at
     most `maxScreenshots`: for each, a file name, what it shows in a few words, the
     app's path where it shows, the commit, and the steps that bring the screen there
     (click, type, wait, wait for), read from the app's own routes and markup. Write it
     with `discovery-harness brief write` and check it with `discovery-harness
     brief-check <slug>`.
   - **The screenshots.** Where `appUrl` is `null`, ask the owner where a copy of the
     app with demo data runs (AskUserQuestion: "On this machine" with its dev command
     and address from the app's own scripts, "On a staging address" for them to give in
     "Other", "No screenshots this time"), and set it with step 4's `--set appUrl=…`.
     Where the app runs on this machine and is not running, start its dev server in
     the background from the app's folder, with the owner's yes, and stop it after.
     Then `discovery-harness changes shoot <slug>`. Look at each screenshot before it
     goes on: it must show the change, and no real person's name, address or data;
     where it shows what it should not, say so, and take it again after the owner has
     fixed the demo data, or leave that screenshot out of the brief.
   - Draft the page's text as step 10b does, from the brief alone, with each screenshot
     where it helps the reader, as `![<what it shows>](<slug>/<name>.png)`, and nothing
     a screenshot does not show said of it. Then `discovery-harness changes
     draft-branch <slug> --draft <that file>`: it puts the brief, the text and the
     screenshots on `discovery/change-<slug>-<date>`.
5. **Tell the owner** in one line per entry and article: the release, what it says, and
   the branch where it waits. Whoever builds the site shows the entry in the site's
   changelog and turns the article into a page once they merge it; the report then
   tracks the article like any page added.

## 11 — The report

Run `discovery-harness report`. It writes the week's report into the history and prints
its headline. Tell the owner, in four to six lines: the three numbers against last week,
whether anything needs them (each item in one line, with what they do about it), and
where the full report is, as a link they can open. Where a number moved less than the
report calls noise, say it held steady. Never estimate a number the report does not
hold.
