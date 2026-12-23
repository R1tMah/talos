---
name: talos-builder
description: >-
  Run, coordinate, and review TALOS builders across git worktrees in Antigravity
  (or via scripts/builder.mjs when Claude Code CLI is available). Use when
  implementing parallel features in .claude/worktrees/*, managing worktree dev
  ports, verifying local PGlite migrations, or cleaning up landed branches.
---

# TALOS Builder Workflow (Antigravity + Claude Code)

TALOS develops each change on its own branch inside `.claude/worktrees/<name>`,
starting from local `prestaging` and keeping the main checkout on `main` clean.

## 1. Two Ways to Run Builders

1. **Antigravity Subagent Builders (preferred inside Antigravity, or when Claude Code is unavailable/rate-limited):**
   - Define a builder subagent (`define_subagent` with `EnableWriteTools: true`) enforcing the builder rules below.
   - Invoke one `self`/builder subagent per feature (`invoke_subagent`), passing the exact worktree path (`.claude/worktrees/<name>`) and its `.builder/brief.md`.
   - Each subagent runs commands directly inside `.claude/worktrees/<name>` (note: prepend `PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"` if `node`/`npm` are not on default sandbox `PATH`).
   - Do **not** use `Workspace: "branch"` when an existing `.claude/worktrees/<name>` worktree already holds the branch and `.builder/` folder; work in that worktree path so `npm run cleanup` and `scripts/dev.mjs` track it cleanly.

2. **Claude Code CLI Builders (`scripts/builder.mjs`):**
   - `npm run builder -- start <name> <brief.md> [--from <branch>] [--model <model>] [--wait]`
   - `npm run builder -- status | log <name> [--all] | resume <name> [msg] | stop <name>`
   - Uses `CLAUDE_BIN` (defaults to `claude`) and writes `.builder/{brief.md,pid,log.jsonl,progress.md}`.

## 2. Mandatory Builder Rules

Every builder (Antigravity subagent or Claude Code session) MUST follow these rules:

- **Read first:** `CLAUDE.md` and `AGENTS.md` (and `node_modules/next/dist/docs/` before writing Next.js 16 code).
- **Stay in your worktree:** Only read/edit/commit inside `.claude/worktrees/<name>` on branch `<name>`. Never switch branches in the main checkout.
- **Stage by name:** Check `git status` and stage files explicitly by name (avoid `git add -A`, which sweeps in generated `AGENTS.md` edits).
- **Verify before every commit:**
  - `npx tsc --noEmit`
  - `npm run test:unit`
  - Prove tests are load-bearing: break the implementation on purpose, confirm the new test fails, then restore.
- **Database & migrations:**
  - Never push (`supabase db push`) or write to production.
  - Check `ls -1 supabase/migrations | tail -n 10` before naming any new migration—the timestamp **must** be later than the newest migration on `main` (and coordinated across parallel builders so timestamps do not collide).
  - Never edit an already-applied migration; fix forward.
  - Copy the latest `public.undoable_table()` / `public.provision_user()` definitions from `supabase/migrations/` rather than rewriting from memory.
  - `npm run test:db` runs against production in a rolled-back transaction, so tests depending on unapplied migrations belong in `tests/db/*.sql` (documented as passing after migration push) and should be verified locally with `scripts/check-*.mjs` when `PGLITE_DIR` is available.
- **Progress & handoff:** Keep `.builder/progress.md` updated with what is done, decisions made, checks run, and any blockers. Commit in small steps on `<name>`, never push or merge.
- **Last message to the owner:** when the run ends, reply in the short format in
  `CLAUDE.md` / `AGENTS.md` under "Reporting a build to the owner" (what you built, where to
  try it, what needs them). Owner Verification below is the full record in `progress.md`, not
  the chat reply.


### Owner Verification in `.builder/progress.md`

Before handing off a completed branch, include a section titled `## Owner Verification`.
Use one short entry per manually verifiable change. Keep implementation notes elsewhere
in the progress file. Each entry includes the following.

- **Change** — What the owner should see or be able to do.
- **Location** — For every user-facing verification item, put a clickable Markdown link
  to the exact affected page alongside its verification steps. Before integration, use the
  assigned worktree's localhost port from `npm run dev -- --print-port` and use an actual
  application route. Include a valid example for a dynamic route when available. If a
  direct link is unavailable, link to the nearest accessible page and give concise
  navigation instructions. Record the app-relative route and required query parameters
  so the coordinator can use the correct route on staging after promotion.
- **Prerequisites** — The account role, settings, permissions, and test data needed. Say when none are needed.
- **Steps** — The actions to take, in order.
- **Expected** — The observable result, including what should still work.
- **Edge cases** — The relevant inputs, states, devices, or viewports to check and their expected behavior.
- **Verification** — Record browser coverage with the browser, viewport, and state checked, or say that browser verification was not performed. Mark remaining manual checks as pending.

For changes with no manual UI check, keep the section and state why manual UI verification
is not applicable. List the automated or technical checks actually run and their outcomes.
Distinguish passing, failing, pending, and inapplicable checks. Report a pass only for a
check that was performed.

## 3. Worktree Scripts (`.mjs` Reference)

- `scripts/dev.mjs` (`npm run dev`): Port `3000` on main checkout; `3001–3099` per worktree via `~/.talos/ports.json`.
- `scripts/builder.mjs` (`npm run builder`): Manages Claude Code CLI worktree sessions.
- `scripts/cleanup.mjs` (`npm run cleanup [-- --remove [--delete-branches]]`): Lists/removes worktrees safely landed in `main` (merge, rebase/cherry-pick, or squash).
- `scripts/db-local/localDb.mjs` + `scripts/check-*.mjs`: Replays migrations in PGlite (`PGLITE_DIR=/path/with/pglite node scripts/check-*.mjs`).
- `scripts/demo-seed.mjs` (`npm run demo-seed`): Seeds deterministic 90-day demo data under RLS.
- `scripts/check-signing-key.mjs`, `scripts/cm-widths.mjs`, `scripts/vapid-keys.mjs`: Signing key check, Computer Modern bullet-fit metrics generator, VAPID key generator.

## 4. Coordinator Review & Landing

When builders finish:
1. Inspect each worktree's `.builder/progress.md`, `git log prestaging..<name>`, and `git diff prestaging...<name>`.
2. Re-run `npx tsc --noEmit` and `npm run test:unit` in the worktree (and on the combined prestaging tree).
3. Follow AGENTS.md: integrate verified branches into local `prestaging` in dependency/migration order, check that migration timestamps are strictly increasing, and push to `origin/prestaging` under the standing approval.
4. Follow AGENTS.md for migrations and approved `npm run promote` to staging. Only ship tested staging via separately approved `npm run ship`.
5. Run `npm run cleanup` (ask the owner before passing `--remove` / `--delete-branches`).
6. Tell the owner in the format under "Reporting a build to the owner" in `CLAUDE.md` /
   `AGENTS.md`, with links to http://localhost:3100. Test results and branch details stay out
   of that message unless something failed.

### Coordinator testing links and staging verification

Before integrating a builder branch, check its `Owner Verification` against the changes
and confirm each user-facing item has a link to a real route on the assigned worktree.
Have the builder fill gaps during handoff. In the coordinator's pre-integration checklist,
put each clickable localhost link alongside its steps so the owner can go straight to the
affected page. Keep the worktree server available for the verification window when
possible, and say when the local link is unavailable. An explicit explanation that UI
verification is inapplicable counts as a handoff. Record any remaining verification gaps
and their source branches.

After the approved staging promotion, confirm the full commit SHA deployed to staging.
Present one checklist for that commit directly in the coordinator conversation when the
batch is ready for the owner. Use the checks already recorded during the work and review.

- Group all manual checks by screen or user flow. Include a clickable link to the exact
  staging screen alongside each user-facing item, plus the navigation path, prerequisites, steps,
  and expected results. Use valid example routes for dynamic pages when available.
  For controls without a direct URL, link to the nearest accessible screen and
  give the remaining steps. Include the links needed for flows that span screens.
- Combine duplicate setup and steps while retaining each distinct acceptance criterion and
  relevant edge case. Cite the source branch or branches on each check or group.
- Separate technical verification results and implementation summaries from the manual
  checklist. Include the results of TypeScript, unit tests, and applicable migration checks.
- Flag pending checks and their unverified conditions, including specific browsers, devices,
  or account states where relevant. Keep missing instructions visible in that same plan.

Use a compact format like this.

```markdown
# Staging Verification

**Staging commit** `<full deployed SHA>`

## Personal Journal

**Location** Home > Personal Journal > Any existing entry
**Prerequisites** An existing entry. Use an empty journal for the empty-state check.
**Source branches** `journal-layout`, `journal-editor`

- [ ] In [Personal Journal](https://talos-staging.vercel.app/tabs/personal), open an entry, edit it, and save. Verify the new layout, saved edit, and preserved entry content.
- [ ] In [Personal Journal](https://talos-staging.vercel.app/tabs/personal), open a long entry at a narrow viewport and verify that it fits without horizontal scrolling.
- [ ] With an empty [Personal Journal](https://talos-staging.vercel.app/tabs/personal), open the journal and verify that the empty state offers a way to add an entry.

## Technical Verification

- TypeScript — <actual result>
- Unit tests — <actual result>
- Migration checks — <actual result or not applicable>

## Outstanding Verification

- <Pending browser, device, or account state>
- <Merged change and source branch with missing instructions, or none>
```
