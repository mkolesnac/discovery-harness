# Working on discovery-harness

This repository is the `discovery-harness` Claude Code plugin and its one-plugin
marketplace. `README.md` says what it does, how it is installed and how it is developed.
It stands alone: it reads no other plugin and needs none (below, „Rules").

## Layout

```
.claude-plugin/marketplace.json     the marketplace; one plugin, source ./plugins/discovery-harness
.github/workflows/tag-version.yml   tags every push to main whose tests pass with the next version (.github/next-version.sh picks it)
.github/workflows/test.yml          runs `npm test` on every pull request to main
plugins/discovery-harness/          the plugin root (${CLAUDE_PLUGIN_ROOT} at install)
  .claude-plugin/plugin.json        name only — no "version": the commit is the version
  package.json, package-lock.json   "type": "module"; Node 24+; vitest; no runtime dependencies
  bin/discovery-harness             the dispatcher, the one executable on the Bash PATH
  lib/cli.mjs                       routing and the built-ins (setup, config, docs, doctor, help)
  lib/tools.mjs                     the tool table: one row per `discovery-harness <tool>`
  lib/setup.mjs                     `setup`: works out discovery-harness.json and writes it
  lib/config.mjs, lib/schemaCheck.mjs   the settings loader and its JSON Schema checker
  lib/defaults.mjs                  the plugin's defaults and the assistants (models, keys)
  lib/projectRoot.mjs               project root, main tree, state folder, user-state folder
  lib/keys.mjs                      the owner's key file and Search Console key file (never printed)
  lib/records.mjs                   reading the product record: the product's name, its sections, its buyers
  lib/product.mjs                   the product record's form and checks
  lib/brief.mjs                     a page brief's form and the publishing rules (checkBrief, checkPage)
  lib/mention.mjs                   a mention draft's form and its rules (checkMention), place keys
  lib/competitor.mjs                a competitor record's form and rules (checkRecord), what a re-read found, a comparison's staleness
  lib/comparison.mjs                a comparison page's rules against the competitor's record (checkComparison)
  lib/tuning.mjs                    a tuning brief's form and rules (checkTuning): one fix to a page already on the site
  lib/change.mjs                    the app's changes (part 6): which commits a buyer could notice, the releases with no entry yet, a changelog entry's form and rules (checkEntry)
  lib/research.mjs                  original research (part 7, regulatory explainers included): a research protocol's form and rules (checkProtocol), its fingerprint and the owner's approval
  lib/watch.mjs                     the watch list (news of the field, in the product's regions): its form and rules (checkWatch), feeds and news pages read into items, the dates an item sets
  lib/run.mjs                       a research run's pure half: sample commands filled in, costs counted, a model's page, the page checks a screenshot measures
  lib/app.mjs                       the app: finding its source, refusing a production address for screenshots, finding a browser
  lib/browser.mjs                   screenshots: a headless Chrome-family browser in a fresh profile, driven over its debugging protocol with Node's own WebSocket
  lib/crawlers.mjs                  whether AI search crawlers may read the site: robots.txt by group, a page before JavaScript
  lib/sources.mjs                   reading the outside pages claims rest on, and whether they still hold their numbers
  lib/sitePages.mjs                 the site's pages: sitemaps and served pages, or the source folder before launch
  lib/native.mjs                    the blind native reader's pure half: a text cut into lines, the reader's brief and call, runs folded by majority, the native examples' form and rules
  lib/net.mjs                       every network call; replays recorded responses under DISCOVERY_HARNESS_REPLAY
  lib/apis/                         Search Console, the four assistants, Google Search's status dashboard and Buffer: request builders and pure parsers
  lib/history.mjs, lib/weeks.mjs, lib/questions.mjs   the history's layout, ISO weeks, the question set's file
  lib/tool.mjs                      what every tool's CLI shares (flags, settings, errors, the day)
  schema/discovery-harness.schema.json   the settings file's schema (version 1)
  tools/<tool>/                     one folder per tool: the CLI, its pure half, its test
  skills/weekly/                    the one skill, /discovery-harness:weekly
  docs/weekly.md                    the skill's procedure, step by step
  docs/settings.md                  the settings, the question set, the history, the secrets, the defaults, what a project may rely on
  tests/                            plugin-wide tests; tests/helpers.mjs makes the fixture project
  tests/fixtures/wordbill/          the invented Wordbill project and recorded responses (make-recordings.mjs writes them)
```

## Rules

- **Standalone.** discovery-harness names no other plugin, calls none and reads none of
  their files or records; nothing in another plugin names it either. It works with any
  site, however it is built: what it needs of a project is its own product record
  (`lib/product.mjs`), the site's source folder, its pages and its public address.
  `tests/interface.test.mjs` fails where a tracked file names another plugin of this
  family by name; a plugin, platform or product that combines them is written outside
  this repository.
- **Its lane.** discovery-harness decides which questions the site should answer, holds
  what a page may claim to a brief, and measures whether the site is found. It never
  edits a site's existing pages, their design or their markup: a new page leaves as a
  brief and a draft of its text, on a branch, for whatever builds the site, and a fix
  to a page already there (a title, a link, a refresh, a redirect) as a tuning brief on
  a branch.
- **What a project may rely on is the plugin's interface.** Consuming projects name only
  what `docs/settings.md` → „What a project may rely on" lists. A rename, removal or
  change of meaning there waits for a release whose first number moves, which adds a
  README section „## Upgrading from <N>.x" (`.github/next-version.sh` reads it). A new
  skill, tool or doc joins that list in the same commit: `tests/interface.test.mjs` fails
  otherwise.
- **No project content in the plugin.** The repository is public and generic: no tracked
  file, file name or commit message names a project the plugin serves, its domain or its
  paths. Examples and fixtures use the invented Wordbill (invoicing for freelance
  translators), and every domain in them is under `.example`.
- **No `${CLAUDE_PLUGIN_ROOT}` at run time.** Only skill text could name it, and the
  skill uses `discovery-harness docs path` instead. `bin/discovery-harness` finds the
  plugin root from its own location; a tool gets it as `DISCOVERY_HARNESS_PLUGIN_ROOT`.
- **One name to call.** The skill and consuming projects call
  `discovery-harness <command>`, never a path into the plugin.
- **The owner runs the skill, Claude runs the commands.** No command prompts on a
  terminal. A question for the owner is asked by the skill with AskUserQuestion, and only
  where the code, the records and the history cannot answer it. A scheduled run asks
  nothing.
- **Secrets are never read or printed.** The key file and the Search Console key file
  are the owner's. `doctor` and `config show` say whether each is set, never a value.
  Tests use invented keys and a key pair made on the spot.
- **Nothing is published by part 1.** Later parts leave every change to the site on a
  branch for the owner to merge; every claim traces to a product fact or a cited source;
  no invented statistics, reviews or quotes; few pages, each with substance, a page the
  site has updated before a new one is added, every new page one level under the
  site's articles folder, and a ceiling on volume that is never a target. Drafts for other sites are
  the owner's to post: they stay outside git, and no command signs in, posts, sends or
  fills a form anywhere. The one exception: where the owner chose a scheduler
  (`scheduler`), `posts send` hands one post draft they approved in that run to it,
  saved there as a draft; nothing is scheduled, published or replied to, and a
  scheduled run sends nothing. What a competitor offers comes only from its own or another
  public page, read on a named date, never from an AI answer; a comparison page states
  those dates. What the app changed comes only from its commits, and its screenshots
  only from a copy with demo data (`appUrl`, never a production address), taken in an
  empty browser profile; the tests drive a stand-in browser
  (`tests/fixtures/fake-browser.mjs`), never a real one.
- **Written in the buyers' language, and read blind.** Every text drafted for buyers is
  written in their `language` from the first word, never through another language, and
  each sentence is read by `native-check`: a fresh `claude -p` call that sees only a
  brief, the sentence and its paragraph (no tools, settings, MCP servers or project).
  The patterns the reader listens for stay in its brief and are never handed to the
  writer. The tests drive a stand-in CLI (`tests/fixtures/fake-claude.mjs`), never a
  model.
- **Adding a tool** is one row in `lib/tools.mjs`, its folder under `tools/`, and its
  name in `docs/settings.md` → „What a project may rely on" → „The commands". The CLI's
  header comment states its usage (`--help` prints it). It runs in the caller's working
  directory and exits non-zero on failure.
- **Tests per tool.** Every tool has a test beside it covering its pure half, and runs
  end to end against the Wordbill fixture with no network and no keys. `npm test` in
  `plugins/discovery-harness/` passes before every commit. A new API response the tools
  read is added to `tests/fixtures/wordbill/make-recordings.mjs`, then the recordings are
  written again.
- **A settings key** is added only for what setup can detect or must ask and what
  differs between projects, in four places: the schema, `lib/setup.mjs`,
  `docs/settings.md` (`tests/interface.test.mjs` fails without its heading) and the
  fixture's `discovery-harness.json`, which sets every key. Anything else is a default in
  `lib/defaults.mjs`, named in `docs/settings.md` → „The plugin's defaults".
- **Project state** goes under `<main tree>/.discovery-harness/` (git ignores it through
  `.git/info/exclude`), user state and secrets under
  `~/.cache/discovery-harness/<project-slug>/`, never in the repository. The settings
  file and the question set are the exception: they are the owner's decisions, kept in
  the site's repository, and so are the product record, the page briefs, the
  competitor records, the tuning briefs, the changelog entries, the research protocols,
  the watch list and the native examples.
  Screenshots and research runs wait in the state folder until their branch.

## Writing docs for people

`README.md` is written for someone who has never seen the plugin: what it does for
them, how they use it, how it works, then reference. One name for each thing everywhere,
every term explained where it first appears, standard English quotes ("…"), no aside
between two dashes, Mermaid diagrams that read on a light page and a dark one with no
`subgraph` and no label that starts like a list, each rendered and looked at in both
themes before it is committed. The procedure's docs (`docs/`) keep their „…".

## Writing to the owner

Every message to the owner, from the skill or in a report, puts what it means for them
first, says plain words before internal names (the name, if at all, in parentheses), and
gives a path or a command only where the owner acts on it. A report never estimates a
number it does not hold.
