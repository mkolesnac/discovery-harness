# The preview

What `/discovery-harness:preview` does, step by step. The skill reads this doc whole
before its first command. It shows the owner which pages the weekly run would consider
for their site, and on what, before anything is drafted: a map of the topics, never a
schedule.

A preview writes nothing and asks no assistant. It runs only commands that read:
`preview`, `product sources`, `product show`, `questions check`, `docs path`, and reads
the site's pages and the sources it names. It never runs `setup --yes`, `product
write`, `questions write`, `ai-check`, `gaps`, `brief`, `research protocol`, `watch
write` or any other command that writes, makes a branch or spends a key, and it never
writes a file of its own in the project. Where the owner wants any of it kept, the next
step is `/discovery-harness:weekly`.

The rules of `weekly` (`discovery-harness docs path weekly`) hold here as they stand:
the same bar, the same ceilings, the same order of judging a question (step 10a), the
same research kinds (step 10g), the same sources. A preview only stops before the
writing.

## 1 — What the run would judge from

Run `discovery-harness preview --json`. It prints:

- `settingsFrom`: `file` where the project has its settings, or `detected`: worked out
  as setup would, with `setupWouldAsk` (what the first weekly run will ask the owner)
  and `setupNotes`;
- the buyers' `language`, `market` and `regions`, and the `articlesRoute` a new page
  goes under;
- `product`: the product record as read, or `saved: false` where there is none;
- `questions`: the question set, each question with what the newest AI check says of
  it (`measured`, `assistantsNotNaming`, `passesAssistantBar`, the competitors named,
  the sites cited instead), or `null` where there is no set;
- `searches`, `pages` (and `pagesFrom`), `briefs`, `research`, `competitors`, `watch`;
- `ceiling`, `bar` and `held`, as `gaps` prints them;
- `waitsOn`: what a real run's new page waits on now, in plain words.

Where `language` is null, take the buyers' language from the product record's buyers
and the site's text, and say in the preview that it was guessed.

## 2 — The product, in memory

Where `product.saved` is true, use the record as it stands.

Otherwise run `discovery-harness product sources` and draft the record as `weekly` step
3a says, from what it names and the docs it lists. Keep the draft in the conversation:
do not show it to the owner for approval and do not write it. Say in the preview that
the topics rest on a draft of the product's facts which the first weekly run confirms
with the owner.

## 3 — The buyer questions, in memory

Where `questions` is not null, use the set as it stands.

Otherwise draft the set as `weekly` step 6 says, from the product record (or the draft
of step 2) and `searches`: in the buyers' language, as a buyer would type it, the kinds
mixed. Do not run `native-check` and do not write the set: these are a preview's
questions, and the first weekly run drafts the real set with the owner.

## 4 — The topics

Judge every question as `weekly` step 10a does, in its order, and give each one of these
outcomes:

- **Answered already**: a page of `pages` answers it. Name the page.
- **An addition to a page**: a page the site has could hold the answer as a section or a
  paragraph. Name the page and what the addition would say. This is the usual outcome.
- **A new page**: no page is about it, and there is more to say than what answers it
  now. Give its route (directly under `articlesRoute`), a working title in the buyers'
  language, the questions it answers (`alsoAnswers` where several share it), and the
  product record's line only this product can say. A question with no such line is
  dropped.
- **A comparison page**: as step 10a's last case says, for a watched competitor.
- **A research piece**: as `weekly` step 10g's first point says, only where the answer
  needs something only a run can give. Name the kind (`tutorial`, `case`, `study`,
  `analysis`, `explainer`), what it would show, and what it would rest on: the
  product's own commands for a tutorial, public records for an analysis, the official
  text of a law of the product's `regions` for an explainer, named by its title and
  number where you know them, each to be read from its official page before any
  protocol. Not every kind fits every product; use only those that do.
- **Dropped**: nothing of substance to add, or nothing only this product can say. Say
  why in a few words.

For each topic, say what it rests on: the product record's lines, and the outside
sources it would cite, by name and address where you know them. A source named from
memory is marked "to be checked". Never give a number, a statistic or a claim that the
record or a source does not hold.

For each topic, say whether it would pass the bar now: yes only where `passesAssistantBar`
is true or its searches pass `bar.searchImpressions`, and `waitsOn` is empty. Everything
else "waits for evidence", with the reason from `waitsOn` in plain words. Before the site
is live and the AI check has run, that is every new page, and the preview says so
plainly: the weekly run would draft none of them yet.

## 5 — Tell the owner

One message, in the owner's language, plain words first:

1. What this is: a preview of the topics the weekly run would consider, nothing written,
   and what it rests on (the saved record and questions, or drafts of them).
2. The topics, strongest first, grouped as: additions to pages, new pages, comparison
   pages, research pieces. Each with its question (in the buyers' language, with a short
   gloss in the owner's language where they differ), its outcome, what it rests on and
   whether it would pass the bar now.
3. The questions dropped, in one line each.
4. What a real run would write now, against the ceiling (`ceiling.maxNewPages` every
   `ceiling.weeks` weeks, a ceiling and never a target), and what it waits on.
5. What would make the preview firmer: setting the project up with
   `/discovery-harness:weekly`, the AI check, the site going live.

Never present the list as a schedule, a count to reach or a promise of pages.
