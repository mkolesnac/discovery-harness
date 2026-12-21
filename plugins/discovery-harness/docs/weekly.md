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

## Writing in the buyers' language

Every text the run drafts for buyers to read (the question set, a page's text, a
mention, the new words of a fix, a changelog entry, a social post) is written in the
buyers' `language`, and in it from the first word. Three things hold for each:

1. **Read the native examples first.** Before the run's first draft in a language, run
   `discovery-harness native-check examples`. Where it exits 1 (no file yet, or
   problems), fill the file before drafting (`settings` → „The native examples"): by a
   web search in the language, find three or more sites first written in it about the
   product's field, in the product's regions: an association of the buyers' trade, an
   authority's guidance, an established publication of the field, a company founded
   where the language is spoken. Never a site translated or localised from another
   language, never the product's own. Read each page with `discovery-harness
   native-check read <address>` and quote whole passages of its prose from what that
   printed, as the page has them, with the address and today's date; never from a
   summary of the page. Then `native-check examples --fetch` must pass, and
   `discovery-harness native-check calibrate` reads them through the reader. Calibrate
   again where a read says the calibration is out of date. Read the file through
   before you write: it is how the field's own writers put things, never lines to copy.
   The file is committed as step 8 does, with the owner's yes. A scheduled run does not
   fill it: it reads its drafts uncalibrated, and says so.
2. **Write in the language, never through another.** No outline, draft or list of
   claims in English, or in the product record's language, first and translated after.
   The procedure's own words, the record's lines and a source in another language say
   what to say, never how: write each sentence afresh, as a native writer of the field
   would put it to this buyer. Prefer sources written in the buyers' language for what
   a claim rests on; a claim from a source in another language is said the language's
   own way, never rendered word for word. Do not write to a list of things to avoid, or
   try to sound natural: write plainly for the reader, and leave the listening to the
   reader below.
3. **Have it read blind.** Once the text is final, and before its own command writes
   it, save it to the session's scratch folder (a page's draft is there already) and
   run `discovery-harness native-check text <file> --kind <kind> --out
   <scratch>/<name>.native.json`. The kind is `page` (a page's text, an article, a
   research piece, the words a fix adds to a page), `mention`, `post`, `changelog` or
   `question`. Each line goes to a fresh reader that sees nothing but it and its
   paragraph, and each paragraph of three sentences or more to another that judges its
   rhythm alone (`settings` → „The native examples" → „The blind native reader").
   - **A FAIL** (exit 1): write that sentence again, in your own way, from the words
     the reader names; its rewrites show what a native writer would do, and one is
     taken only where it says what the sentence must. Change nothing the reader did not
     name. Read it again once, with `--previous <that file>`, which sends only what
     changed. A sentence that still fails stands as rewritten, and the message that
     hands the draft over names it with the reader's words.
   - **An edit**: take it where it says the same thing better; otherwise keep the line,
     and say to the owner in a line why it stands.
   - **A FLAT paragraph** (exit 1): its rhythm runs flat, its sentences of one length
     and one build. Write the paragraph again, in your own way, from what the reader
     says makes it flat: join, split or reorder its sentences as what each one says
     calls for, with the same claims and nothing added. Never vary a sentence only to
     vary it, and never add a fragment, a question or an aside for effect: the aim is a
     paragraph that follows its thought, not one that looks irregular. Read it again
     once with `--previous`, which sends the paragraph and its sentences. A paragraph
     that still reads flat stands as rewritten, and the message that hands the draft
     over names it.
   - **Exit 4** (the reader could not be asked: no `claude` CLI, or it failed): the
     draft goes on, and the message and the report say it was not read by a native
     reader, and why.
   - Where the read says the reader is not calibrated, or too strict, in the language,
     say so in a line with the draft: its FAILs and FLATs are then advice.
   The author's own note on a page („From the author") is read too, but never rewritten:
   a FAIL or an edit there goes to the author in a line, and they change their words or
   keep them. The reader decides the wording alone: what a line may claim is still the brief's, the
   record's and its sources'. A rewrite goes back through its command's checks like any
   change, and one that would change a claim is not made.

## 0 — Which run

Run `discovery-harness config show --json`.

- Exit 3 (no settings file): the first run. Go to step 1.
- Exit 0: a later run, unless the question set is missing (`questionsPath` does not
  exist), in which case go to step 5 and on from there. Where the settings have no
  `articlesRoute` (a file written before version 2), run step 4 first, which settles
  it, and commit the file as step 8 does. Go to step 9 otherwise.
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
- `regions`: nothing names a country the product is sold in. Ask which countries' laws
  apply to it (AskUserQuestion: the countries its copy and prices point to, and
  "Everywhere, no region"), and set `--set regions=<CZ,EU>` or `--set regions=global`.
- `appUrl`: the address given is the production app. Screenshots are never taken there,
  since its screens show customers' data: ask for the address of a copy with demo data
  (on this machine, or staging).

Where its `notes` say the regions were read from the buyers' markets, confirm them with
the owner (AskUserQuestion: "Only <the regions>", "More countries", "Everywhere"): the
watch list follows those countries' laws and no others, so a whistleblowing service sold
only in Czechia follows Czech and EU law. Set the answer with `--set regions=…`.

Where its `notes` say the social profiles were read from the site's links, confirm
them with the owner (AskUserQuestion: "Yes, post from these", "Change them", "We post on
none"): post drafts are written for those profiles and no others. Set the answer with
`--set social=<network>=<profile>;…`, or `--set social=` for none.

Where its `notes` say a scheduler's key is in the key file, confirm it with the owner
(AskUserQuestion: "Yes, send the posts I approve there as drafts", "No, I'll copy
them"): each post still waits for their yes, one by one, and only goes there as a
draft they schedule themselves. Set "No" with `--set scheduler=none`.

Where its `notes` say the site has no folder for articles yet, tell the owner in the
step's message that new pages will go under the folder it chose (`/blog`), and that they
can name another.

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
  tools or named competitors, never the product), and two or three `brand` questions.
- Add two or three `fact` questions, which name the product too: each asks about one
  line of the product record a buyer would act on, its price, what it does, and at
  least one about what it never does („Can Wordbill translate my .docx files?"). They
  are not scored; step 10j holds their answers to the record.
- Turn the strongest real searches into the questions behind them.
- Ask only what the facts say the product is for. No question rests on a capability the
  facts do not list.
- Write them as „Writing in the buyers' language" (above) says: the native examples
  first, and the draft, one question a line, read blind with `--kind question` before
  the owner sees it.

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

Then draft the **watch list**, as step 10h's first part says, and ask the owner to
confirm it.

The first report (step 11) sets the baseline: every later week is compared with this
one.

## 8 — Keep it, and make it weekly

The settings file, the question set, the product record, the competitor records, the watch list and the native examples belong in the repository, so a change to any of them shows in its history; the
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
- `indexDue`: run `discovery-harness index-status`. Once a week it also checks whether
  the crawlers behind AI search may read the site (robots.txt with its
  „Content-Signal" lines, and each page with a brief as served before JavaScript,
  with the title, the Article structured data and the canonical its brief asked
  for), before launch from the robots.txt in the site's source folder. Its warnings
  go in the report as they are; the fix is the site's own robots.txt or how its
  pages are built, so nothing here changes it. A crawler that gathers text for
  training only, or „ai-train=no", is the owner's choice, never a warning.
- `aiDue`: run `discovery-harness ai-check`. Where it reports failed answers, run it once
  more: it asks only those again. Once in 4 weeks it also asks the fact questions.
- `factsDue` (this week holds fact answers not yet judged): step 10j.
- Always: `discovery-harness mention check`. It fetches the posts the owner made on
  other sites and does nothing where there are none.
- Always: `discovery-harness posts check`. It asks the scheduler where each post the
  owner sent there stands (sent, failed, removed) and does nothing where there are
  none. Where it fails (the key refused, the scheduler unreachable), tell the owner
  in one line what it said, and go on.
- `competitorsDue`: run `discovery-harness competitors check`. It reads every page the
  competitor records rest on; step 10d brings what changed up to date.
- `changesDue`: run `discovery-harness changes` (step 10f reads what it printed).
- `watchDue`: run `discovery-harness watch check`; step 10h weighs what it found.
  `watchListDue` (no watch list yet): a run the owner typed drafts it in step 10h; a
  scheduled run leaves it, and the report says so.
- Where `discovery-harness research` lists a tutorial under `rerunDue` (the app changed
  the files its steps depend on): run `discovery-harness research rerun <slug>`. A step
  that broke, or an output that changed what the page shows, is an update to that page
  in step 10e (`"kind": "update"`, its edits from the rerun), or a retire where the task
  is gone.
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
- **Update a page** ("the pricing page still says $10", "the formats page should
  mention .pdf now"): step 10e, as an update, with `tune save --add` where `tune` has
  run this week.
- **Write more pages** ("write a page every week", "suggest more"): say plainly that the
  ceiling (`maxNewPages` in `newPagesWeeks` weeks) and the bar hold whatever is asked,
  because thin pages cost the site more than they bring, and offer the additions to
  existing pages instead.
- **Fix a page** ("write the title fix", "retire the about page", "suggest fixes"): step
  10e, from its third item for the picks they name, or from its first for new ones.
- **Write about an app change** ("write the changelog for 1.4", "write an article about
  the rush fee"): step 10f, from its second item for the releases they name.
- **Change the watch list** ("follow the data protection office too", "drop that news
  site", "we sell in Slovakia now"): step 10h's first part, from the list as it stands;
  where the countries changed, step 4 with `--set regions=…` first.
- **A social post was posted** ("I put the LinkedIn post up, here's the link"): find its
  draft in `discovery-harness posts list`, then `discovery-harness posts posted <slug>
  --url <the address they gave>`. **Send to the scheduler** ("put the LinkedIn one in
  Buffer"): `discovery-harness posts send <slug> --approved` for the drafts they named,
  where `scheduler` names one; where it is `"none"`, ask whether to turn it on (step 4
  with `--set scheduler=buffer`, and the key in the key file, which `doctor` names). **Dropped** ("skip the X one"): `discovery-harness
  posts dropped <slug> --why <their reason, in a few words>`.
- **Draft posts** ("write a post about the minimum-fee page"): step 10i for the pages or
  items they name; a page older than `postArticleWeeks` weeks may be drafted when they
  ask. **Change the profiles** ("we're on Bluesky now", "we left X"): step 4 with
  `--set social=…`, the whole list as it should stand.
- **Add a proposed question** ("yes, add the question about AI agents"): step 6's write,
  with the question added to the set as it stands.
- **Drop a fix** ("I won't merge the title change"): tell the owner they delete its
  branch, `discovery/tune-<slug>`; the brief stays in the working tree until they do,
  and the page may be tuned again `tuneRepeatWeeks` weeks after it was written.

A changed settings file or question set is committed as in step 8, with the owner's
yes. A scheduled run changes neither.

## 10a — Pages worth adding

Skip this step where `history --json` said `candidatesDue: false`, unless the owner asked
for new suggestions.

The aim is few pages, each worth reading. A ceiling is the most the site takes, never a
target: where nothing passes the bar below, suggest nothing. That is a good week.

Run `discovery-harness gaps`. It prints, as JSON, the evidence a candidate rests on:
each question of the set with this week's AI evidence (the assistants that answered
without naming the product, the competitors named, the sites cited instead,
`weeksNotNamed`: in how many of the last `bar.ofWeeks` weeks enough assistants answered
it without naming the product, and `searchesRun`: the web searches the assistants ran
to build their answers that came back in `bar.weeks` of those weeks), the
newest search week's searches with the page Google showed for each (`onHomepage`: no
page answers it), the site's pages with their titles and headings, the briefs already
written, the `ceiling` (new pages over the last weeks), the `bar` a new page's evidence
must pass, and `held`: pages added before that moved nothing. While `held` lists one, no
new page is suggested: say so, and suggest that page's rework or retirement in step 10e.

Judge each question, and each strong search without a question behind it, in this order:

1. **Is it answered already?** Where a page's title or heading answers it, it is no gap,
   however weak that page's numbers: that page is step 10e's to tune.
2. **Could a page the site has hold it?** Read the pages closest to the question
   (WebFetch, or their source files before launch). Where one covers the topic and the
   answer would be a section or a paragraph of it (a feature page that can say which
   formats count, an article whose next question this is), the candidate is an addition
   to that page: `"extend": <its route>`. This is the usual outcome. A new page is the
   exception, for a question no page of the site is about.
   A question's `searchesRun` show what an assistant looks up to answer it (a price, a
   limit, a file format, "does it work with…"). Each one no section of the closest page
   answers is evidence for an addition to that page, and says what the addition holds.
   It is never a reason for a new page of its own: one page per search an assistant ran
   is the thin page this plugin exists to avoid.
3. **Is the evidence strong enough for a new page?** At least `bar.assistantsNotNaming`
   assistants answer it without naming the product, or its searches were shown
   `bar.searchImpressions` times or more in the newest search week, and that held in
   at least `bar.weeks` of the last `bar.ofWeeks` weeks (`weeksNotNamed` for the
   question; `gaps save` counts the search weeks). Answers vary from run to run, so one
   week is not enough. Weaker: drop it, or make it an addition to a page.
4. **Is there more to say than what answers it now?** Read the pages the assistants cite
   for it and Google shows for its searches. A new page must give a reader what those do
   not: a worked example, a calculation from the product's own rules, a rule or a
   regulation with its source, a deep and niche case the others skip. Where they already
   say it all, or the page would be a list of tips anyone could write, drop it.
5. **What only this product can say?** Find the line of the product record that answers
   the question as no competitor's page could. No such line: drop the question.
6. **A comparison page?** `gaps` gives, per watched competitor, the questions whose
   answers name it and not the product, the searches that hold its name, its record and
   the comparisons written. Where a `comparison` or `alternative` question, or a search
   with a competitor's name, is answered by naming that competitor without the product,
   a comparison page may be the candidate: `vs` where buyers weigh the two,
   `alternatives` where they look for something instead of it. One in the ceiling's
   weeks at most (`ceiling.comparisons`), and only for a competitor whose record has
   lines on what the buyers weigh; a competitor without a record gets one first (step
   7's last paragraph) when the owner chooses the page.

Where several questions share one answer, they make one candidate: `"alsoAnswers"`
lists the others.

Save the candidates that passed, at most three, strongest first, with
`discovery-harness gaps save`, a JSON list of `{"questionId", "alsoAnswers",
"question", "evidence", "unique"}` with either `"extend"` (the page to add to) or
`"route"` and `"searches"` (a new page: the searches behind it, as `gaps` printed them),
and for a comparison page `"competitor"` and `"comparison"` (`vs` or `alternatives`):
`evidence` one line in plain words ("3 of 4 assistants answer without naming Wordbill;
the homepage shows for 'how to invoice a translation agency' at 11"), `unique` the
fact's line, `route` directly in the articles folder (`bar.articlesRoute` +
`/<slug>`, one level, nothing deeper), in the site's language. A question asked in the
question set keeps its id; a search without a question takes `null`. Where none passed,
save `[]`: the report then says that nothing passed the bar.

Where the owner typed this command themselves (a scheduled run never asks), show the
candidates in one message and ask (AskUserQuestion, multiSelect, one option each):
"Which of these should I write?", with "None this week" last. Say for each whether it is
an addition to a page (which one) or a new page. Step 10b writes those chosen; `brief
write` refuses a new page past the ceiling. A scheduled run stops here: the report lists
the candidates, and the owner picks the next time they type the command.

## 10b — Write a page

For each **addition** the owner chose: it is an update to that page (step 10e, third
item, „an update"): run `discovery-harness tune` where it has not run this week, add the
pick with `discovery-harness tune save --add` (`[{"route": <the page>, "kind":
"update"}]`), and write the edits from the candidate's evidence and the product record.

**The author.** Every brief names a real person as the page's author („Author and
dates", from the `author` setting), and `brief write` refuses one while the settings
name nobody. Where `config show --json` has no `author`, a run the owner typed asks
once, before the first brief: who reads each page before its branch is merged, and
whose name it should carry (AskUserQuestion: "Me", "Someone else on the team"); then,
in a follow-up, their name, their role in a few words, a sentence or two about them,
the addresses of their own profiles elsewhere, and the site's page about them if it
has one. Write down what they give, in their words; never make up a name, a photo, a
credential or a line of the bio, and never polish it. Set it with step 4's `--set
author.name=… --set author.role=… --set author.bio=… --set author.links=… --set
author.page=…`. A scheduled run asks nothing and writes no brief until it is set.

For each **new page** the owner chose:

1. **Draft the brief** in the buyers' language, from the product record, its buyers and
   the candidate's evidence. Every claim names its basis: a section of the record, or an
   outside source you read today, with its address and
   today's date. Use an outside source only for what the record cannot say (how agencies
   pay, what a regulation requires), and read it before you cite it. No number, rating,
   review or quote that is not in the record or a source.
   - „What answers it now" (`ranksNow`): each page the assistants cite and Google shows
     for the question, read today, and in a line what it lacks.
   - „What the answer says" (`claims`): at least `briefMinClaims`, of which at least
     `briefMinSourced` rest on outside sources about the reader's problem.
   - „What a reader gets here and not there" (`adds`): what step 10a's fourth question
     found, as claims: the worked example, the calculation, the rule with its source.
   - „What only <product> can say" holds the candidate's `unique` line at least.
   - „Why not a page the site has" (`considered`): the pages of the site closest to the
     question, read in step 10a, and in a line each why it cannot hold the answer.
   - „From the author" (`authorNote`), in a run the owner typed: ask the author once
     for a few sentences of their own on the question (what they saw with customers,
     why the product works the way it does, a mistake they made), with "Skip" as an
     option. Put in exactly what they wrote, in their words: never draft, extend or
     polish it, and leave it out where they skip. A scheduled run leaves it out.
   - „What the page must not say" holds the record's "never does" lines that touch the
     question. Links: the site's pages that answer the next question a reader has, and
     the pages that should point here.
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
   either fails. Where it refuses for want of substance and the substance is not there,
   do not pad the brief: drop the page, or make it an addition to the page closest to
   it, and tell the owner why.
3. **Draft the page's text** in Markdown, in the buyers' language, from the brief alone:
   its claims, nothing more, with what only the product can say and what the page adds
   at its heart, and the author's note, where there is one, word for word under its
   own heading. It is the text of the page, not its design: no layout, no
   markup, no structured data. Save it outside the repository (the session's scratch
   folder), have it read blind (above, „Writing in the buyers' language", `--kind
   page`), then run `discovery-harness brief draft-branch <slug> --draft <that file>`.
   It checks the text against the brief and puts the brief and the draft on the branch
   `discovery/page-<slug>`, without touching the owner's checkout. A comparison page's
   text says when the competitor's pages were read („Ledgerly's prices as its pricing
   page showed them on 17 December 2026"), next to what it says of them, and gives
   each row both sides as fairly as the brief does.
4. **Tell the owner** where each page is waiting: the branch's name, that whoever builds
   the site turns the draft into the page (with its byline, its two dates and the
   tags the brief's „Author and dates" asks for), and that nothing reaches the site
   until they merge it. Merging is the author's review: the page goes out under their
   name, so they read it first. Once the page is live at its route, the report tracks it. Where the built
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
2. **Pick** at most the cap's `max` less `writtenThisWeek`, strongest first, and none
   where no place is worth a mention: the cap is a ceiling, never a target. For each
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
   Have its text read blind first (above, „Writing in the buyers' language", `--kind
   mention`). Write it with `discovery-harness mention write < <the JSON>` (`settings` → „The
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
   weeks (`inAiAnswers`: what Google's AI Overviews and AI Mode showed and sent of
   them, already inside those numbers), the searches it shows for, its page brief,
   when it was last tuned, and its
   **signals**: `title` (seen but rarely clicked, against the site's own pages),
   `links` (no page links to it; a link its brief asked for is missing), `refresh` (a
   page brief whose facts, sources or question no longer hold, or that moved nothing),
   `retire` (moved nothing, or its question was retired), `split` (two of the site's
   pages take turns for one search, so neither holds it). Its `comparisons` are step
   10d's, not this step's; its `changes` are the changelog entries of the last weeks,
   for the updates below.
2. **Pick** at most `cap.max` less `cap.writtenThisWeek`, strongest first, and none
   where no page needs a fix: a page that says what no longer holds first (an update or
   a refresh), then a title whose page is shown most, then splits, links and retires.
   A `split` names both pages. Read both and fix the weaker one, never both: the one
   kept is the page with the clicks and the brief behind it. Where the weaker page has
   a question of its own, an `update` makes it about that question and drops the
   search's words from its title and headings; where it answers the same question, a
   `retire` merges what is worth keeping into the stronger page and redirects to it;
   where both are worth keeping as they are, `links` has the weaker page point to the
   stronger one for that search.
   An `update` has no signal: read each page that describes a feature one of `changes`
   touched, and each page this week's candidates `"extend"` (WebFetch, or the source
   file before launch), against the product record. Where the page now says something
   wrong or out of date (an old limit, a removed option, a format it does not name), or
   lacks what a new feature or a buyer question adds to it, pick it as an `update`. A
   page added from a brief whose facts changed is a `refresh` instead. For a page with both a `refresh` and a `retire` signal: refresh where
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
     session's scratch folder;
   - an **update**: read the page today (WebFetch), and for each edit quote its words
     exactly as they read (`"now"`, to replace them, or `"after"`, to add after them),
     give the new words in the page's own voice (`"to"`), why in plain words, and the
     basis: a section of the record (`"fact"`), a commit of the app (`"change"`, as
     `changes` printed it), or a source read today. At most `maxEditsPerUpdate` edits;
     where a page needs more, it needs a rewrite from a brief, which is the owner's
     call.
   The new words (a title and description, an update's `"to"`, a refresh's text) are
   read blind before `tune write`, each in a paragraph of its own (above, „Writing in
   the buyers' language", `--kind page`).
   Then `discovery-harness tune draft-branch <slug>` (for a refresh, with `--draft
   <that file>`): it puts the tuning brief, and for a refresh the page brief and its
   new text, on `discovery/tune-<slug>`, without touching the owner's checkout. A pick
   added after `tune save` (an addition from step 10b, an update from step 10f) is saved
   with `tune save --add`.
4. **Tell the owner** in one line per fix: what changes on which page and why, and the
   branch where it waits. Whoever builds the site makes the change once they merge it;
   the report then sets the page's numbers before the fix against those after.

## 10f — The app's changes

Skip this step where `history --json` said `changesDue: false` (done this week, or no
app source set), unless the owner asked to write about an app change. Nothing is
published: each changelog entry, update and article leaves on a branch (`settings` →
„The changelog entries", „The tuning briefs", „Articles about an app change").

1. Read what `discovery-harness changes` printed: each release with no entry yet, and
   its commits with their diffs. A scheduled run that has no evidence yet runs it.
   Where it lists no release, skip the rest of this step.
2. **Pick**, per release, the commits a buyer could see or use: a new or removed
   feature, a changed limit, price or plan, a new language, format or integration, a
   fix to something a buyer met. Read each commit's diff and the words it adds, not its
   message alone. Never a commit that changes only tests, dependencies, tooling or
   docs, or a refactor a buyer cannot tell apart; `internal: true` marks those. At most
   `cap.maxChangesPerEntry` a release. A release with none gets no entry. An article is
   rare: pick one (at most `cap.articlesLeft`, and usually none) only for a change that
   answers a buyer question of the set in depth, that the screens show at work, and
   that would pass step 10a's bar for a new page; otherwise the change is a changelog
   line and an update to the pages that describe it. Save the picks:
   `discovery-harness changes save`, a JSON list of `{"release", "notable": [commits],
   "article": <commit> | null, "question": <the question id, with an article>}`. A
   scheduled run stops here: the report lists the releases, and the next run the owner
   types writes them. Where the owner typed the command, show each release's picks in
   one message, a line each in plain words, and ask (AskUserQuestion, one question a
   release, multiSelect, one option per change): "Which of these changes should the
   changelog for <release> say?", with "None of them" last; then, where an article was
   picked, "Write an article about <the change>, with screenshots of the app?" ("Yes",
   "No").
3. **Write the entry** for each release with changes chosen, in the buyers' language,
   one line a change: what a buyer can now do or will notice, never how the code does
   it, with no number its commits do not hold, read blind first, one change a line
   (above, „Writing in the buyers' language", `--kind changelog`). `discovery-harness changes write <
   <the JSON>` (`{"release", "changes": [{"text", "commits", "fact"}]}`); it refuses an
   entry that breaks a rule, naming each problem. Fix and write again. Then
   `discovery-harness changes draft-branch <release slug>`.
   - **The pages that describe what changed.** For each change of the entry, find the
     site's pages that describe that feature (their titles and headings in the evidence
     `discovery-harness tune` prints, then the pages themselves, read today), and where one no
     longer says what the app does, or a new feature belongs on it, write an update
     (step 10e, third item, „an update"; its edits rest on the commit, `"change"`).
     Write the change into the product record first where it alters what the product
     does (step 3a's write, with the owner's yes). Save each pick with `discovery-harness
     tune save --add`. An update is the first answer to a change; an article is the
     exception.
4. **An article**, where the owner said yes:
   - Where the change alters what the product does, write it into the product record
     first (step 3a's write, from the record as it stands, with the owner's yes): the
     article's "What only …" rests on the record, never on a commit.
   - Draft the brief as step 10b does, with every section it asks for (an article is
     held to a new page's bar), its `questionId` the pick's question, and `"change"`:
     the release, its claims (each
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
5. **Tell the owner** in one line per entry, update and article: the release, what it
   says or what changes on which page, and the branch where it waits. Whoever builds the site shows the entry in the site's
   changelog and turns the article into a page once they merge it; the report then
   tracks the article like any page added.

## 10g — Original research

Only where the owner typed the command and asked for research, step 10a found a
question no page of the site can answer without first-hand material, or step 10h
weighed a new law or rule as an `explainer`. A scheduled run
never begins one: its report may name a question that would make a piece, nothing more.
Research is the rarest page there is: `research` prints the ceiling's `left`, and most
months nothing passes. That is a good month.

1. Run `discovery-harness research`. Judge each question as step 10a does (answered
   already, a page the site has could hold it, the evidence, what answers it now), and
   then once more: **does the answer need something only a run can give?** A tutorial
   needs a task the reader does with the product, every step of it runnable; a case
   study needs a sample one may show, before and after; a study needs a question near
   the product's subject that an experiment or a survey of public pages answers, with
   variants named before it runs; an analysis needs real past cases with public records
   (decisions, rulings, official reports) a reader would want explained; an explainer
   needs a law, rule or guidance of the product's `regions` that binds its buyers, with
   its official text public (its own ceiling, `explainersLeft`). Not every kind
   fits every product: use only those a question clears the bar for.
   A question that a page of claims and sources answers well is step 10a's, not this
   step's.
2. **Write the protocol** with `discovery-harness research protocol < <the JSON>`
   (`settings` → „The research protocols"): the method, the sample and whose it is, the
   steps read from the product's own source (its commands, routes and markup, never
   guessed), a study's variants and measures, an explainer's instrument, whom it
   affects, its obligations with their articles and its deadlines, each read from the
   official text and none from memory, and the limits. It refuses a protocol that
   breaks a rule, naming each problem; fix and write again. Where the substance is not
   there, drop the piece rather than pad it.
3. **Ask the owner** in one message: what the piece will show and why buyers want it,
   the steps in a line each, the sample and whose it is, and what it may cost (the
   limits, and the estimate for the owner's own commands). Then AskUserQuestion: "Run
   this research as written?" ("Yes, run it", "Change it first", "Not now"). Only on
   "Yes" run `discovery-harness research approve <slug>`. A protocol written again after
   that waits for a yes again.
4. **Run it** with `discovery-harness research run <slug>` (`settings` → „The research
   runs"). Where a step needs the app's demo copy and it is not running, start it as
   step 10f does, with the owner's yes, and stop it after. Read what it printed: every
   step, what failed and why. Look at every screenshot and every page read: anything
   showing a real person's data, or naming a person the protocol's `people` rules out,
   is left out of the piece. A step that failed for a reason the run can fix (the demo
   copy was not running) is fixed and the protocol run once more with `--again`; a
   result that is merely disappointing is a result, and the piece reports it as it is.
   Tell the owner in a line what the run found and what it cost.
5. **Draft the brief** as step 10b does, with every section it asks for, its route and
   question the protocol's, and `"research"` (`settings` → „Research pieces"): what the
   run found, each claim on the step that recorded it, in plain words and with no
   number the step did not record; every variant of a study, the poor results too; a
   made sample said as such. Write it with `discovery-harness brief write`.
6. **Draft the page's text** from the brief alone, showing the commands, outputs and
   screenshots as the run recorded them, with each screenshot as
   `![<what it shows>](<slug>/<name>.png)`, and a short note on the method and the day
   it ran. Have it read blind as step 10b does. Then `discovery-harness research
   draft-branch <slug> --draft <that file>`.
7. **Tell the owner** where the piece waits: the branch, and that it carries what the
   run made so a reader can reproduce it.

## 10h — News in the field

What the product's regulators, official journals, the tools it rests on and its field
published since last week, so a new law, a regulator's decision or a tool everyone
talks about reaches the owner and, where buyers will ask about it, a page.

1. **The list** (the first run, a request, or when `watch show` lists a problem: a
   source outside the regions, one that has not answered for three weeks, or a product
   record confirmed after the list). Run `discovery-harness watch evidence --json`, and
   find the sources yourself, by searching the web: for each of the `regions`, the
   regulators whose rules bind the product or its buyers and the official journal its
   laws are published in (for the EU, the Official Journal; for a country, its
   gazette), where each has a feed (RSS or Atom) or a page listing its news; for the
   `dependencies` and the standards the product record names, their release feeds; and
   two or three news sources of the field in the buyers' language. Only official pages
   for a regulator or a journal, and only sources in the regions (releases and news may
   be `global`). Then `discovery-harness watch write --fetch < <the JSON>`; it refuses
   a list that breaks a rule, naming each, and an address that does not answer or shows
   no items. Fix and write again. Show the owner the list in one message, a line per
   source with why it is there, and ask (AskUserQuestion: "Keep this list", "Change
   it"). A scheduled run never drafts or changes the list.
2. **Weigh each new item** of `discovery-harness watch show --json` (`items`), reading
   its page where the title leaves it unclear. Ask, in this order:
   - **Out of the regions?** An item about another country's law (a news site's story
     on a German rule for a product sold in Czechia): `none`, "outside the regions".
   - **A new law, rule, decision or guidance that binds the product's buyers?** From a
     regulator or a journal: `explainer`, a regulatory explainer built from its official
     text (step 10g, kind `explainer`; it needs the owner's yes like any research). Where
     a page the site has covers that law already: `update`, with its `route`.
   - **A release that changes what a page says** (a new version of a format, a removed
     option): `update`, with the page's `route`, written in step 10e.
   - **A tool or a topic everyone is talking about?** Only where it answers a buyer
     question of the set: `tutorial`, with that question's id (step 10g, when the owner
     asks for research). Where no question covers it but buyers will ask: `question`,
     with the question proposed in the buyers' words; it is added only once the owner
     says yes (step 6's write). Hype with no buyer question behind it: `none`.
   - Everything else: `none`, with why. Most weeks every item is `none`: that is a good
     week.
   Save them with `discovery-harness watch save < <the JSON>`.
3. **An explainer's text changed** (`watch show`'s week, `texts` with `changed`: the
   report lists it under „What needs you"): read the text again, and say in a line what
   changed. Where the owner says yes, run the protocol again (`research run <slug>
   --again`; it stands approved while the protocol is unchanged, and a change the text
   asks of it is written and approved again first), then `brief write --refresh` from
   the new attempt and the page's draft, as step 10g's fifth and sixth items do.
4. **Tell the owner** in one line per item that is not `none`, the urgent ones first
   (the report lists each under „What needs you" with the date it sets): what it is,
   the date it sets, and what the run proposes. A page waits for the owner's yes, as in
   step 10b; a scheduled run proposes and writes nothing.

## 10i — Posts for the social profiles

Posts on the product's own profiles bring readers to what the site published. Every
post is a draft the owner posts themselves, or, where the settings name a scheduler
(`scheduler`), one they approve for it, which waits there as a draft for them to
schedule. The plugin never signs in, schedules or publishes.

1. Run `discovery-harness posts due --json`. Where `social` is `"none"`, skip this
   step. Where it is `"not asked"` and `pagesToPost` is above 0 (a page written from
   a brief is live), a run the owner typed asks once which networks the product has a profile on
   (AskUserQuestion, multiSelect: LinkedIn, X, Bluesky, Threads, Mastodon, Facebook,
   and "None"); the profiles' addresses come in "Other" or a follow-up. Pick the
   networks that fit the product's buyers and regions first in the options (LinkedIn
   for a tool bought by businesses, a network the buyers' country uses). Set them with
   step 4's `--set social=…`, or `--set social=` for none. A scheduled run asks
   nothing and skips the step.
2. **Pick** at most the cap's `max` less `writtenThisWeek`, and none where nothing is
   worth saying: the cap is a ceiling, never a target. First the `articles`, each page
   on each network it lacks a post on; then at most one `news` item, and only where
   the item itself is worth the followers' attention (a rule that sets a date, a
   decision that changes what buyers do), never a release note nobody outside the team
   reads. A refreshed page is worth a post only where the refresh changed what it
   finds.
3. **Draft** each, in the buyers' language, for its network:
   - an `article` post opens with the page's finding, the one claim of its brief a
     reader would stop for (a worked case, a number the brief holds, what only the
     product can say), in plain words, then a line on what the page shows, then its
     link. No "new blog post" opener, no question that baits a reply, no hashtags
     beyond the field's own (`postMaxHashtags` at most). Its claims are the brief's,
     by their text, finding first;
   - a `news` post says what the rule or the decision does and when, from the item's
     official page (read it with WebFetch first; its address and today's date are the
     claim's source), and a line on whom it affects. It links to the official page, or
     to the site's page about it where one is live;
   - LinkedIn and Facebook take a few short paragraphs; X, Bluesky and Threads one or
     two sentences and the link; on LinkedIn, `"linkInComment": true` where the owner
     prefers the link in the first comment.
   Have its text read blind first (above, „Writing in the buyers' language", `--kind
   post`). Write it with `discovery-harness posts write < <the JSON>` (`settings` → „The social
   post drafts" gives its form); it refuses a draft that breaks a rule, naming each
   problem. Fix and write again. A scheduled run drafts too: the drafts wait for the
   owner, and the report lists them.
4. **Tell the owner** in one message: for each draft, the network and the profile it
   goes on, and the text to post, as `discovery-harness posts show <slug>` prints it, so
   they can copy it. Say that they post it themselves, and that they tell the next run
   where they posted it, or that they dropped it.
5. **Hand approved drafts to the scheduler**, only where `posts due` says
   `scheduler.name` is not `"none"`, and only in a run the owner typed. Where
   `scheduler.keySet` is false, say in one line that the scheduler's key is not in the
   key file yet, so they copy the posts this week, and go on. Otherwise, after step 4,
   ask once for every draft waiting (`waiting`), each one its own question
   (AskUserQuestion, one question per draft, with the network and its first line in the
   question): "Send to <the scheduler> as a draft", "I'll post it myself", "Drop it".
   For each "Send", run `discovery-harness posts send <slug> --approved`: it saves the
   text in the scheduler as a draft on that profile, and nothing goes out until the
   owner schedules it there. For "Drop it", `posts dropped <slug> --why "the owner
   dropped it"` (their reason, where they gave one). Never send a draft the owner did
   not pick in this run, never more than they picked, and never from a scheduled run.
   Where `send` fails (a profile not connected there, a key refused), tell the owner
   what it said and leave the draft waiting. Tell them in one line which drafts wait in
   the scheduler for them to schedule; where a post's link goes in its first comment,
   that they add the comment themselves once it is up.

## 10j — What the assistants get wrong

Skip this step where `history --json` said `factsDue: false`. An assistant asked about
the product by name can state an old price, a feature it never had, or mix it up with
another product; a buyer who believes it leaves. This step holds each claim to the
product record, and never to what another answer says.

1. Run `discovery-harness facts`. It prints the fact answers of the week, each with the
   pages it cited, the product record's text and the verdicts a claim can take.
2. **Split** each answer into the claims it makes about the product, each word for word
   from the answer. **Judge** each against the record alone: `correct`; `outdated` (the
   record says it changed); `wrong` (the record says otherwise, or its „never does"
   lines rule it out); `missing` (the answer says it can't, where the record says it
   does); `confused` (it describes another product, named in `confusedWith`). Name the
   record line each verdict rests on. Where a claim cites a page, name the page in
   `source`. Mark `raise` where a claim speaks of safety, legal standing, fraud, a data
   breach or a named person. A claim the record does not cover is no verdict: ask the
   owner with AskUserQuestion whether it holds, and where it does, it is a line for the
   product record (step 4), never a guess. A scheduled run leaves those out and the
   report says so.
3. Save them all: `discovery-harness facts save < <the JSON list>`. It refuses a claim
   not in its answer, a verdict without its record line, or an answer left unjudged. It
   reads each cited page a wrong claim rests on and groups the wrong claims into
   findings, each with its routes.
4. **Route** each finding (a claim made once is only listed, and waits for another
   answer):
   - `raised`: tell the owner first, in plain words, what the assistant says and where
     from. Nothing is drafted; what to do is theirs.
   - `update`: a page of the site says it, or says too little to correct it. It is an
     `update` pick in step 10e for that page, its edits from the record line.
   - `correction`: another site's page says it. Draft a `correction` mention (step 10c's
     third and fourth items): the page's wrong sentence word for word in `wrong`, the
     record's fact as its claim, the disclosure, nothing offered. The owner sends it.
   - `memory`: no page carries it, so the assistant has it from what it learned before.
     Nothing on another site fixes that quickly: the report lists it, and a page of the
     site that states the fact plainly (step 10e) is the slow fix.
5. **Tell the owner** in one line per finding: what the assistant gets wrong, how often,
   and what the run proposes.

## 11 — The report

Run `discovery-harness report`. It writes the week's report into the history and prints
its headline. Tell the owner, in four to six lines: the three numbers against last week,
whether anything needs them (each item in one line, with what they do about it), and
where the full report is, as a link they can open. Where a number moved less than the
report calls noise, say it held steady. Never estimate a number the report does not
hold. Where a draft of this run went out unread by the native reader, or with a sentence
it still fails or a paragraph it still reads as flat, say so in a line, naming the draft.
