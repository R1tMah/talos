# TALOS — now

What's happening this week. Read it at the start of a task. The coordinator updates it after
each merge; builders don't edit it. Last updated 2026-12-24 from branches, commits and
`npm run builder -- status`. "(?)" marks what that couldn't settle. Tasks and briefs live in
the [development hub](https://talos-development-hub.niftysundae32.chatgpt.site/), whose phase
letters are the ones to use.

## In progress

- **9D: optional power-user resume building.** Almost done, per the owner. Worktrees
  `9d-bases` and `9d-prompt-discovery`, driven from another session. (?) No commits on them yet
  on this machine.
- **`connector-no-journal-reads`** (builder): removes `read_journal_entries`, so the Claude
  connector can't read any journal.
- **`ai-off-setting`** (builder): lets users turn AI off and on themselves in Settings. Needs
  a migration, so it goes to staging before it can be tried.
- 9A, 9B and 9C are merged into `prestaging` and on staging.

## Next (proposed order)

1. Decide the remaining privacy gaps in PRODUCT.md: Season text in the connector's
   `period_overview`, journal text in unprefixed Chat messages and one-shot `EOD:` messages.
2. 9E: generic interviews and prep, with custom activity types.
3. 9F: lightweight contacts and follow-ups.
4. 9G (capture and integrations) and 9H (default workspace, onboarding, Home cards).
5. 9I: migration, QA and independent beta testing.

## Waiting on my review

- **The staging batch** (54 commits on staging, not on prod): Phase 9A–9C, unified journals
  (6F) and journal capture, editable journal entry dates, the Season example rewrite, Copy user
  context, everyday-settings priority for non-owner accounts. It has migrations. Ship only
  when you say so. (?) Whether you've tested it on staging yet.
- **`no-resume-name`**: finished; you confirmed the direction. Applications stop asking for a
  resume name. Next: review and merge into `prestaging`.
- **Older unmerged branches**: `6d-journal-capture`, `recruiting-adaptive`,
  `user-settings-priority`, `weight-export-no-lifts`, `lifts-export-button`, `group-export`,
  `protein-factor` (suggests 0.8 g protein per lb; the app says 0.7), `consistent-tracker-menus`,
  `watch-card-refresh`, `home-stat-labels`. Each has 1–2 commits not in `prestaging`.
  (?) Some may be superseded by later merges; keep, merge or drop?
