---
name: preview
description: "Use when the owner of a product's site wants to see, before anything is drafted, which pages and articles discovery-harness would consider writing for it: the topics, the buyer question behind each, whether it would be an addition to a page the site has or a new page, the research pieces that fit the product (tutorials, case studies, studies, analyses of public cases, explainers of the rules of its regions), what each would rest on, and whether it would pass the bar now. A dry run: it writes nothing, makes no branch, asks no AI assistant and needs no key, and works before the project is set up (it drafts the product's facts and the buyer questions in memory). Not for writing a page, setting the project up or measuring it; those are /discovery-harness:weekly."
argument-hint: ""
---

# /discovery-harness:preview

Show the owner which pages the weekly run would consider for their site, and on what,
without writing anything. A map of the topics, never a schedule.

The procedure is the plugin's doc `preview`. Get its path and read it whole before the
first command:

```
discovery-harness docs path preview
```

Then follow it from its first step. Its rules of judgment are those of the doc `weekly`
(`discovery-harness docs path weekly`), which it points to where needed.

Rules that hold throughout:

- **Nothing is written.** Run only the commands the procedure names, all of which only
  read. Never run setup with `--yes`, never a `write`, `save`, `approve`, `run` or
  branch command, never `ai-check`, and never write a file in the project. A draft of
  the product record or the questions stays in the conversation.
- **The owner runs this skill; Claude runs the commands.** Never hand the owner a
  command to type, and ask nothing the code and the records can answer.
- **Every topic rests on a fact or a named source.** No invented number, statistic,
  review or quote; a source named from memory is marked "to be checked".
- **Few pages, each worth reading.** The same bar and ceilings as the weekly run: an
  addition to a page the site has comes before a new page, a new page needs strong
  evidence and something only this product can say, and every ceiling is a ceiling,
  never a target. A preview with nothing that would pass the bar now says so.
- **Write to the owner in plain language**: what it means for them first, internal
  names only in parentheses, and no paths or commands unless they act on them.
