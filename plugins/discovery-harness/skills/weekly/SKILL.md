---
name: weekly
description: "Use when the owner of a product's marketing site wants to know how people and AI assistants find it: how often Google shows the site and for which searches, which pages Google has not indexed and why, and whether ChatGPT, Perplexity, Claude and Gemini name the product when a buyer asks them. Typed with nothing after it, once a week or from a scheduled task: the first time it sets discovery-harness up (the product record, Search Console, the AI keys, the buyer questions) and takes a baseline; every later time it measures what is due, suggests pages worth adding, drafts mentions for the other sites AI assistants cite instead (forum replies, directory listings, notes to article authors, for the owner to post), re-reads the watched competitors' own pages and keeps comparison pages true to them, suggests fixes to the pages already on the site (titles seen but rarely clicked, missing links, stale pages to refresh or retire, updates where the product outgrew a page's words, each as a brief on a branch), writes a changelog entry for each release of the product's app from its real commits, updates the pages that describe what changed and, rarely, where a change answers a buyer question in depth, an article about it with screenshots of the real app (each on a branch), reads the news of the product's field (its regulators, official journals, the tools it rests on, only in the regions the product is sold in) and flags a new rule that sets a date soon, drafts posts for the product's own social profiles about each page the site published (and, rarely, a new rule worth telling followers about), for the owner to post, and writes the week's report. Also when the owner asks to set discovery-harness up, to see this week's report, to change the buyer questions, to watch other competitors, to write a suggested page (a checked brief and a draft of the page, on a branch), to write or refresh a comparison page with a competitor (every line of it dated and sourced), to draft mentions, to write a suggested fix to a page or update what a page says, to write the changelog or an article about an app change, to change which sources of news are followed, to draft social posts or change which profiles they are for, or says they posted or dropped one. Not for changing the site's pages, titles or design itself, and never for posting anything."
argument-hint: ""
---

# /discovery-harness:weekly

Measure how the product's site is found, in Google and in AI assistants' answers, and
report it to the owner in plain words: what changed since last week and since the
baseline, and whether anything needs them. The first run sets everything up. Every later
run asks the owner nothing unless something broke.

The procedure is the plugin's doc `weekly`. Get its path and read it whole before the
first command:

```
discovery-harness docs path weekly
```

Then follow it from its first step. It names every command it runs; every command is
`discovery-harness <command>`, never a path into the plugin. The settings file, the
history and the secrets are described in the doc `settings`
(`discovery-harness docs path settings`), which the procedure points to where needed.

Rules that hold throughout:

- **The owner runs this skill; Claude runs the commands.** Never hand the owner a
  command to type. Ask the owner with AskUserQuestion, and only what the code, the
  records and the history cannot answer.
- **Never read or print a secret.** The key file and the Search Console key file are
  the owner's to fill; `discovery-harness doctor` says whether each is set. Never ask
  for a key in the conversation.
- **Nothing is published.** A page the owner chose is left on a branch for them to
  merge. A mention for another site is a draft the owner posts under their own
  account, and so is a post for the product's own social profile; the skill never
  signs in, posts, sends or fills a form, and never writes a review. The skill never edits the site's existing pages, titles, structured data or
  sitemap; those belong to whatever builds the site.
- **Every claim traces to a fact or a dated source.** No invented number, statistic,
  review or quote; no page without something only this product can say.
- **Few pages, each worth reading.** A page the site has is updated before a new one is
  added; a new page needs strong evidence, more than what answers its question now, and
  a place directly in the site's articles folder. Every number of pages is a ceiling,
  never a target, and a week with nothing worth writing writes nothing: two new pages
  in four weeks, comparisons and articles about app changes included; three mention
  drafts, three social posts and three fixes to existing pages a week; a page tuned once in eight weeks,
  an update that keeps it true aside. What a competitor offers comes only from its
  pages, read on a named date, never from an AI answer or memory; a comparison page
  shows those dates. What the app changed comes only from its commits, and its
  screenshots only from a copy of the app with demo data, never from production.
  `brief write`, `brief-check`, `mention write`, `posts write`, `competitors write`, `tune write` and
  `changes write` hold every brief, page, draft, post, record, fix and changelog entry to it.
- **Written in the buyers' language, and read blind.** Every text for buyers is written
  in their language from the first word, never drafted in another and translated, after
  reading the language's native examples; each sentence is then read by a blind native
  reader (`native-check`), each paragraph for its rhythm too, and only the sentences it
  fails and the paragraphs it reads as flat are written again.
- **Write to the owner in plain language**: what it means for them first, internal
  names only in parentheses, and no paths or commands unless they act on them.
