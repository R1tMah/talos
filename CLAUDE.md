# TALOS — working notes

Committed on purpose, so builders in worktrees read it too. Next.js-specific guidance lives
in `AGENTS.md`: this is Next.js 16, so read `node_modules/next/dist/docs/` before writing
Next code.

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

- **Never `git checkout` another branch in the main checkout.** Other Claude sessions may
  share it. Inspect with `git show <branch>:<path>`, `git log` and `git diff a..b`, and do
  branch work in a worktree.
- **Stage files by name, and check `git status` before committing.** `git add -A` sweeps
  in stray files, such as an `AGENTS.md` that `next dev` rewrote.
- **There are no pre-commit hooks, and no eslint.** Before committing a TypeScript change,
  run `npx tsc --noEmit` and `npm run test:unit`.
- **`main` is prod. Work reaches it only through `staging`.** A push to `main` deploys to
  `t4l0s.vercel.app`, which beta users use. A push to `staging` deploys to
  `talos-staging.vercel.app`, which only the owner uses. So a finished branch merges into
  `staging`, never straight into `main`. `staging` merges into `main` only after the owner has
  checked talos-staging and says it's good. Merge in a temporary worktree (see above), and ask
  the owner before each merge and each push.

## Tools (scripts/)

- **`npm run dev` picks the port.** The main checkout always gets 3000, which the Chrome
  extension expects. Each worktree gets its own port from 3001 up, remembered in
  `~/.talos/ports.json`, so several dev servers can run at once.
  `npm run dev -- --print-port` prints the port without starting the server.
- **Builders are background Claude sessions (or Antigravity subagents), one per change.** Write a brief, then run
  `npm run builder -- start <name> <brief.md>` (or, inside Antigravity / when `claude` quota is unavailable, launch a `talos-builder` subagent per `.agents/skills/talos-builder/SKILL.md` in `.claude/worktrees/<name>`). Each builder gets its own worktree in
  `.claude/worktrees/<name>`, on branch `<name>`, with the env files copied and packages
  installed. Check on CLI builders with `npm run builder -- status`, and read one's work with
  `npm run builder -- log <name>`. After a stop, or to answer a question it left in
  `.builder/progress.md`, run `npm run builder -- resume <name> [message]`.
  A builder commits but never pushes or merges. `claude` may not be on PATH (the VS Code
  extension ships its own copy): set `CLAUDE_BIN` to it if `start` can't find it.
- **Nothing tells you when a builder ends.** It's its own process, not a subagent. Right
  after starting one, run `npm run builder -- wait <name>` as a **background** command, or
  start it with `--wait`, also in the background. `wait` exits when the builder stops,
  printing how it ended (exit 0 only if it finished without an error), and that exit wakes
  you up.
- **A good brief** gives:
  - the goal and why it matters;
  - the files and docs to read;
  - what's already been ruled out or decided;
  - what's out of scope;
  - how to check the work is done.
  The builder knows only what the brief, `CLAUDE.md` and the code tell it.
- **Reviews are done by builders.** The owner doesn't use Codex. When a change needs another
  review round, brief a builder to do it.
- **After a builder finishes**, review its branch: its log, `.builder/progress.md`, `git log`,
  and `npx tsc --noEmit` plus `npm run test:unit` re-run in its worktree. Then merge it into
  `main` yourself, and run `npm run cleanup`. Cleanup lists each worktree and whether it can go: no uncommitted
  changes, no builder running, and all its work in main, whether merged, rebased or
  squashed. `npm run cleanup -- --remove` removes those worktrees, and adding
  `--delete-branches` deletes their branches too. Ask the owner before removing anything.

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
- **Never write to the production database without the owner.** Migrations go up with
  `npx supabase db push`, and the owner runs it.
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

- **Two halves, neither a copy of prod.** The staging app (`https://talos-staging.vercel.app`,
  Vercel deploys branch `staging`, behind Vercel Authentication) runs on prod's env vars and
  **prod's database** on purpose: only the owner signs in there, so a code bug reaches only them.
  It shows a STAGING strip because `NEXT_PUBLIC_ENV=staging` is set for that branch only. The
  staging Supabase project (ref `hbniqpobabqmvfatavjf`; prod is `qneiloaifvvepvvyvvft`) has no app
  on it: it exists to rehearse migrations. Its secrets are in the main checkout's gitignored
  `.env.staging.local`, which isn't copied to worktrees. Never print or commit it.
- **The flow, per change:**
  1. Build on a branch.
  2. If it has a migration, `npm run db:push:staging` (pushes to staging only, from a throwaway
     workdir, so the repo stays linked to prod), then the relevant `scripts/check-*.mjs`. Those
     that read Supabase env take `node --env-file=.env.staging.local`.
  3. The owner pushes it to prod with `npx supabase db push`.
  4. Merge the branch into `staging`, push, and the owner tests it on talos-staging.
  5. Only when the owner says it's good: merge `staging` into `main` and push. That's prod.
  Since the staging app shares prod's database, a migration is live for beta users from step 3,
  under prod's current code. Git pushes never apply migrations: only `db push` does.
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
- **Keep prod's current code working.** Expand first, contract in a later release. Ship 2–4 in a
  migration of their own, never bundled into a feature's.
- **`npm run test:db` still targets prod** (the linked project). That's unchanged.
- **Rebuilding staging from scratch needs `scripts/db-local/base.sql` first** (the tables made in
  the dashboard). It also inserts a bare `auth.users` owner row that GoTrue can't see: the real
  staging project had that row patched by hand.
