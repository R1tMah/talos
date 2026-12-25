# TALOS — ChatGPT and Codex working notes

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Product context

Four short docs at the repo root. Read them when:

- [NOW.md](NOW.md): at the start of every task. What's in progress, next, and waiting on the
  owner's review.
- [PRODUCT.md](PRODUCT.md): before product, design or copy work, and before anything that
  touches journals, Seasons or what reaches a model. What TALOS is, its principles, privacy
  boundaries and what we won't build.
- [DECISIONS.md](DECISIONS.md): before changing direction on something, so you don't undo a
  choice. Newest first.
- [ROADMAP.md](ROADMAP.md): when choosing what to work on next. Its priorities are proposed
  until the owner confirms them.

**The coordinator keeps NOW.md current without being asked.** Whoever merges into
`prestaging` updates NOW.md in that same push. That's the coordinator after a builder's
branch, or a chat that built and merged the work itself. Move what merged out of In progress,
add what now waits on the owner, and change the "Last updated" date. Update it the same way
after a promote or a ship, and when the owner decides something that changes what's next.
Update DECISIONS.md too when a decision changed. Builders don't edit either file: they put a
changed decision in `.builder/progress.md` for the coordinator to copy over. If NOW.md
conflicts in a merge, resolve it by hand. The code wins on what exists; these docs win on
what the owner intends.

## How to work

- **Measure, don't reason.** When the question is "can that happen in real data?", check
  it and answer with the number. A guess about row counts, matches or query counts loses
  to a query that took ten seconds.
- **Prove a test is load-bearing.** Break the code on purpose, watch the test fail, then
  restore it. This matters most for anything invisible in the output: ordering, undo,
  RLS, query counts.
- **Comments that restate the code get deleted**, and constants used once get inlined.
  A comment has to say something the code can't: why, not what.
- **One file per export, named after it.** A helper riding along in a component file goes
  into its own file.

## Git

- **Never `git checkout` another branch in the main checkout, and never edit files there.** It
  is only ever on `main` and clean. Other agent sessions share it, and each works in its own
  worktree. Inspect with `git show <branch>:<path>`, `git log` and `git diff a..b`, and do
  branch work in a worktree.
- **Stage files by name, and check `git status` before committing.** `git add -A` sweeps
  in stray files, such as an `AGENTS.md` that `next dev` rewrote.
- **There are no pre-commit hooks, and no eslint.** Before committing a TypeScript change,
  run `npx tsc --noEmit` and `npm run test:unit`.
- **Builder branches → `prestaging` → `staging` → `main`.** Start from local `prestaging`.
  After review and verification, always merge finished builder branches into local
  `prestaging` in a separate worktree and push it to `origin/prestaging` without asking for
  separate approval. Vercel skips Git deployments for `prestaging` via `vercel.json`. It has
  no app, credentials or database of its own. Only promote a batch when the owner requests it.
  Never merge a feature straight into `staging` or `main`.
- **New checkout.** Fetch origin. If local `prestaging` is missing, create it with
  `git branch --no-track prestaging origin/staging` (use `origin/prestaging` instead if
  published and up to date). Check for unpublished work on the original machine first.
  If the histories diverge, reconcile with owner approval. Never reset pending work.
- **After pushing `staging` from a temporary worktree, fast-forward local `staging`.** Local
  `staging` is usually checked out in another worktree, so the push leaves it behind, and
  `npm run ship` stops while it is. Find it with `git worktree list`. If that worktree is clean
  (no changes but untracked `node_modules`), nothing is running in it, and `staging` has no
  commits of its own, run `git merge --ff-only origin/staging` there. Otherwise leave it and tell
  the owner.
- **After pushing `origin/prestaging` from a temporary worktree, fast-forward local
  `prestaging`.** A push from a detached or temporary checkout moves GitHub but not the local
  branch, so the next session that merges into local `prestaging` starts from a stale tip, and
  a push in between splits the two (then `npm run promote` stops). Find where `prestaging` is
  checked out with `git worktree list`. If that worktree is clean (no changes but untracked
  `node_modules`), nothing is running in it, and local `prestaging` has no unpushed commits, run
  `git merge --ff-only origin/prestaging` there. Otherwise leave it and tell the owner. Before
  merging into local `prestaging`, fast-forward it from `origin/prestaging` the same way.
- **Local prestaging pushes have standing approval.** That
  approval covers only pushing local `prestaging` to `origin/prestaging`. Ask before every
  other `git push` and before running `npm run promote`, `npm run ship`, or `npx supabase db push`.
  Codex must check approval directly because Claude's permission settings apply only to Claude.

## Tools (scripts/)

- **`npm run dev` picks the port.** The main checkout always gets 3000, which the Chrome
  extension expects. Each worktree gets its own port from 3001 up, remembered in
  `~/.talos/ports.json`, so several dev servers can run at once.
  `npm run dev -- --print-port` prints the port without starting the server.
- **http://localhost:3100 always serves `origin/prestaging`.** `npm run live` keeps a detached
  worktree in `.claude/worktrees/prestaging-live` at the latest `origin/prestaging` (fetched every
  minute, hot-reloaded, `npm ci` and a restart when the lockfile changes) and runs `next dev` on
  3100, outside `npm run dev`'s range. Check integrated work there. `--once` updates without
  serving; `--install-agent` writes a launchd agent that keeps it running. Cleanup always keeps
  that worktree. It uses the local `.env.local` database and has none of a branch's unapplied
  migrations, so a feature that needs one fails there, as anywhere locally.
- **Builders are background Claude sessions (or Codex subagents), one per change.** Write a brief, then run
  `npm run builder -- start <name> <brief.md>` (or, when using Codex with delegated work, launch a `talos-builder` subagent per `.agents/skills/talos-builder/SKILL.md` in `.claude/worktrees/<name>`). Each builder gets its own worktree in
  `.claude/worktrees/<name>`, on branch `<name>`, with the env files copied and packages
  installed. Check on CLI builders with `npm run builder -- status`, and read one's work with
  `npm run builder -- log <name>`. After a stop, or to answer a question it left in
  `.builder/progress.md`, run `npm run builder -- resume <name> [message]`.
  On completion, builders include the `Owner Verification` section in `.builder/progress.md`
  using the [talos-builder skill](.agents/skills/talos-builder/SKILL.md).
  A builder commits but never pushes or merges. `claude` may not be on PATH (the VS Code
  extension ships its own copy): set `CLAUDE_BIN` to it if `start` can't find it.
- **Direct testing links are required for every user-facing verification item.** In the
  builder's `Owner Verification` handoff and the coordinator's checklist, put a clickable
  Markdown link next to the steps for that item. Before integration, use the assigned
  worktree's localhost port. After staging promotion, use the deployed staging app.
  Verify actual application routes, include a valid example for dynamic routes when available,
  and link to the nearest accessible screen with navigation steps when a direct link is
  unavailable. Review links before integrating. Follow the
  [talos-builder skill](.agents/skills/talos-builder/SKILL.md) for the complete handoff.
- **Keep the coordinator turn open while builders run.** Wait for each assigned builder
  to finish or hit a blocker, then report the outcome to the owner without waiting for
  a status request. For Codex subagents, wait for their completion or error notification.
  For Claude CLI builders, immediately start `npm run builder -- wait <name>` in the
  background, or launch `start --wait` in the background. The wait command reports how
  the builder stopped and exits with code 0 only if it finished without an error.
- **A good brief** gives:
  - the goal and why it matters;
  - the files and docs to read;
  - what's already been ruled out or decided;
  - what's out of scope;
  - how to check the work is done.
  The builder knows only what the brief, its instructions and the code tell it.
- **Reviews are done by builders.** When a change needs another
  review round, brief a builder to do it.
- **After a builder finishes**, review its branch: its log, `.builder/progress.md`, `git log`,
  and `npx tsc --noEmit` plus `npm run test:unit` re-run in its worktree. Then merge it into
  `prestaging`, update NOW.md (see Product context), push to `origin/prestaging`, and run `npm run cleanup`. Cleanup lists each
  worktree and whether it can go: no uncommitted changes, no builder running, and all its
  work in main, whether merged, rebased or squashed. `npm run cleanup -- --remove` removes those worktrees, and adding
  `--delete-branches` deletes their branches too. Ask the owner before removing anything.

- **For a staging batch**, consolidate the builder handoffs by screen or flow and give the
  owner one checklist with direct staging screen links for the deployed commit, following the
  [talos-builder skill](.agents/skills/talos-builder/SKILL.md).

## Reporting a build to the owner

The owner usually hands over a brief and comes back to the last message. They read it to learn
what changed and where to look. Lead with that, not with how the work went. This applies to
every agent's last message after building: a builder run straight from a chat, or a
coordinator reporting a merged branch.

```markdown
**What I built**
One to three plain sentences on what the owner can now do or see, in the app's words
(screens, buttons, fields), not the code's.

**Try it**
- [Screen name](http://localhost:3100/route): what to tap, and what should happen.

**Needs you** (leave this out when nothing does)
- <a decision, a migration that has to go to staging first, a part not built, a failed check>
```

- **Links go to the screen.** After the merge, use http://localhost:3100, which serves
  `origin/prestaging` and picks up a push within about a minute. Before the merge, use the
  worktree's port and say it isn't on prestaging yet. If the change needs a migration it won't
  work on 3100 or any local port, so say so under **Needs you** and don't send a link that
  breaks. A change with nothing on screen (a script, a cron, the database) gets one line
  saying how it shows up, or that it doesn't.
- **No noise.** Leave out test and type-check results, file and function names, branch names,
  SHAs, commit lists and how the work went. Mention a check only when it failed or was
  skipped, under **Needs you**, in one line. The full record stays in `.builder/progress.md`
  and the git log, for when the owner asks.
- **Plain words, short.** Aim for under 15 lines. Name things the way the owner sees them on
  screen. If a term only makes sense in the code, rephrase it.
- **Running several builders.** Builders finish at different times. If each finish gets its
  own long message, the owner has to scroll back and piece the batch together. So the latest
  message alone must say where everything stands:
  - Every coordinator message while a batch is running starts with the same board, one row per
    builder, in the same order each time:

    ```markdown
    | Change | Status |
    |---|---|
    | New journal layout | ✅ Merged, try it below |
    | Applications pipeline | ⏳ Building |
    | Resume library | 🔍 Reviewing |
    | Interview prep | ❓ Needs you (see below) |
    ```

    Name each change in plain words, not by its branch. The only statuses are Building,
    Reviewing, Merged, Needs you and Failed.
  - When a builder finishes while others are still running, send the board plus at most one
    line about it. Hold its full report until the batch is done, unless it needs the owner now.
  - When the last builder finishes, send one combined report in the format above: one **What I
    built** line per change, one **Try it** list grouped by screen, and one **Needs you** list
    for the whole batch.
  - Anything the owner has to answer goes at the bottom under **Needs you**, never in the
    middle of a message.

## Conventions

- **Adding an export is three steps.** Write `lib/exports/<key>.ts`, one `defineExport({…})`
  whose `load` reads the tab's whole history itself and throws when a read fails. Add it to
  the list in `lib/exports/index.ts`, in Settings > Export's order. Put
  `<ExportButton tab="<key>" />` on the screen, or give the definition a `settingsOnly`
  reason. The sheet, Settings > Export and the key type all come from that list, and
  `tests/unit/exportAll.test.ts` fails if a step is skipped. Changing what an export gives
  changes its snapshot there: update it with `npx vitest run -u` only on purpose.

## Database (Supabase)

- **`npm run test:db` runs against the linked PRODUCTION project.** Each file in
  `tests/db/` runs inside a transaction that never commits, so it leaves no rows behind,
  but it reads live data. Don't write tests that depend on what's currently in the
  owner's data. For quick SQL checks, use a throwaway local Postgres instead.
  `DB_FILES=extension,weights npm run test:db` runs only those files (`-t` doesn't save time).
- **Never write to the production database without the owner.** Migrations reach prod only
  through `npm run ship`, which the owner approves. Never a manual `npx supabase db push` from
  the main checkout: it lacks staging's migration files and can hold other sessions'
  uncommitted ones, which then land on prod.
- **Never edit a migration that's already applied.** Fix forward in a new migration.
- **A new migration's timestamp must be later than the last applied one.** `db push`
  refuses a pending migration dated before an applied one. Check the newest file in
  `supabase/migrations/` before naming yours.
- **`db push` runs each migration in a transaction,** so a top-level `LOCK TABLE` fails
  (25P01). Wrap it, and whatever needs the lock, in `do $$ begin ... end $$;`.
- **Every row belongs to a user.** A new table gets `user_id uuid not null default
  public.default_user_id() references auth.users(id)`, RLS policies using
  `user_id = (select auth.uid())`, and `user_id` first in every unique index. Writes go
  through security-invoker functions, so RLS applies inside them. A security definer
  function skips RLS and must filter by user itself. Only shared reference data, such as
  `lc_catalog`, has no `user_id`. `is_owner()` is kept for owner-only features such as
  custom tools. Since `20261211100000_user_ownership.sql`.
- **Server code with no session acts as a user.** `userClient(userId)` signs a JWT for them, so
  RLS applies. `serviceClientFor(userId)` is the service role on their behalf (no RLS, so every
  read names the user) and is only for what a session can't do. The bare `createAdminClient()`
  has no user: a user-owned insert through it fails. There is no owner fallback.
- **Undo runs on the `public.actions` log.** A write function logs an action row, and Undo
  replays it. A table that Undo can touch must be listed in `public.undoable_table()`.
  That function is redefined in full each time, so a migration that adds a table copies
  the latest definition, found with
  `rg -l "function public.undoable_table" supabase/migrations`, and adds to it. Never
  rewrite it from memory.
- **Soft delete only.** Rows get `deleted_at`. They're never removed.

## Staging

- **Two apps, two databases.** Prod: branch `main` → `https://t4l0s.vercel.app`, Supabase
  `qneiloaifvvepvvyvvft`, which the main checkout is `supabase link`ed to. Staging: branch
  `staging` → `https://talos-staging.vercel.app` (behind Vercel Authentication), Supabase
  `hbniqpobabqmvfatavjf`. Only the owner uses staging. Their staging account has prod's owner
  id, so `is_owner()` works there. `npm run demo-seed -- --staging [--owner]` gives it data.
- **Vercel Preview vars scoped to branch `staging`** point it at the staging project (the four
  Supabase vars, `WATCH_CRON_SECRET`, `TALOS_MCP_TOKEN`, the VAPID pair, `PLAID_ENV=sandbox`,
  `NEXT_PUBLIC_ENV=staging`). Everything else is shared with prod, and previews of other
  branches still get prod's values. `NEXT_PUBLIC_ENV=staging` shows the STAGING strip.
- **Vercel env vars are Sensitive and can't be read back** (the team forces it). A prod value
  that isn't in `.env.local` exists only in Vercel: never delete or overwrite one without the
  owner.
- **Staging's Vault `watch_refresh_url` carries `?x-vercel-protection-bypass=`,** so pg_cron
  gets past Vercel Authentication.
- **`.env.staging.local` holds staging's keys** (plus `STAGING_OWNER_PASSWORD` and
  `VERCEL_AUTOMATION_BYPASS_SECRET`). It's gitignored, and builders get a copy in their worktree
  like every `.env*` file. Never print or commit it.
- **Promote a batch.**
  1. Run `npm run promote -- --dry-run` from a checkout containing the command. Review
     the whole local `prestaging` batch against `origin/staging`. Check TypeScript and
     unit tests on the combined tree. Keep pending migrations in timestamp order.
  2. If the batch adds migrations, review `npm run db:push:staging -- --dry-run` in a
     clean worktree at that exact prestaging commit. With owner approval run
     `npm run db:push:staging` there immediately before promotion. Keep the currently
     deployed staging code working until the new deployment is ready.
  3. With approval for the staging push, run `npm run promote` (for migrations append
     `-- --migrations-applied=<full SHA>` only after successful application). This
     fast-forwards remote staging in one push. Verify local staging is synced as above.
  4. The owner tests the batch on talos-staging. Only after explicit ship approval
     run `npm run ship`. Later work in prestaging waits for the next batch.
  A migration reaches beta users only after the owner has used it on staging, and just before
  the code that needs it. Git pushes never apply migrations: only `db push` does, and for prod
  only ship runs it.
- **`npm run ship` promotes `origin/staging` to `main`**, by fast-forward, only when local
  `staging` is pushed, everything on `main` is already in `staging`, prod has no migration
  `staging` lacks (drift), and `tsc` plus the unit tests pass on staging's tree (in a temporary
  worktree). Then, after one y/N, it runs `supabase db push` from that worktree (the exact sha
  being shipped, linked to prod), confirms prod's migration list, and only then pushes `main`. If
  it fails in between, it says what prod's database now has, and re-running continues.
  `--dry-run` runs every check, lists what it would apply, and changes nothing. Codex runs it
  only when the owner says to ship.
- **CI** (`.github/workflows/ci.yml`, on push to `main` and `staging`, and on PRs): `tsc`, unit
  tests, every migration replayed into PGlite (`npm run db:replay`), and the local-DB checks
  (`npm run db:checks`). No secrets.
- **Most `scripts/check-*.mjs` run on a local PGlite copy** of the schema, not on staging or
  prod: `PGLITE_DIR=<dir with @electric-sql/pglite installed, outside the repo> node
  scripts/check-<name>.mjs`. Write one per risky migration. `check-signing-key.mjs` is the one
  that reads a real project: `node --env-file=.env.staging.local` for staging.
- **Before writing a migration, say in your progress notes which of these it does.** Each is live
  for every user the moment it reaches prod:
  1. rewrites a shared function (log, undo or settings writes: one definition serves all users);
  2. changes RLS policies (one user could see another's journals, spending or bank data);
  3. changes a pg_cron tick function (weekly email, push tick, letters, inbox scan, Plaid sync:
     real emails and pushes within minutes);
  4. backfills or updates existing rows (bypasses the actions log, so Undo can't reverse it);
  5. changes sign-up provisioning (`provision_user`, the `auth.users` triggers: breaks every
     invite);
  6. adds constraints, drops or renames (breaks prod's current code, which is still running);
  7. changes owner-only gates (`is_owner`, `*_owner_only`).
  New tables, and nullable columns only new code uses, are safe.
- **Keep prod's current code working.** Ship applies migrations before it pushes `main`, so
  prod's old code runs on the new schema for a while (longer if ship stops in between). Expand first, contract in a later release. Ship
  2–4 in a migration of their own, never bundled into a feature's.
- **`npm run test:db` still targets prod** (the linked project).
- **Rebuilding staging from scratch needs `scripts/db-local/base.sql` first** (the tables made in
  the dashboard). It also inserts a bare `auth.users` owner row that GoTrue can't see: the real
  staging project had that row patched by hand.
