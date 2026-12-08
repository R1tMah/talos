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

## Database (Supabase)

- **`npm run test:db` runs against the linked PRODUCTION project.** Each file in
  `tests/db/` runs inside a transaction that never commits, so it leaves no rows behind,
  but it reads live data. Don't write tests that depend on what's currently in the
  owner's data. For quick SQL checks, use a throwaway local Postgres instead.
- **Never write to the production database without the owner.** Migrations go up with
  `npx supabase db push`, and the owner runs it.
- **Never edit a migration that's already applied.** Fix forward in a new migration.
- **A new migration's timestamp must be later than the last applied one.** `db push`
  refuses a pending migration dated before an applied one. Check the newest file in
  `supabase/migrations/` before naming yours.
- **`db push` runs each migration in a transaction,** so a top-level `LOCK TABLE` fails
  (25P01). Wrap it, and whatever needs the lock, in `do $$ begin ... end $$;`.
- **Access is owner-only through `is_owner()`.** Every table gets RLS policies that use
  `(select public.is_owner())`, and writes go through security-invoker functions.
- **Undo runs on the `public.actions` log.** A write function logs an action row, and Undo
  replays it. A table that Undo can touch must be listed in `public.undoable_table()`.
  That function is redefined in full each time, so a migration that adds a table copies
  the latest definition, found with
  `rg -l "function public.undoable_table" supabase/migrations`, and adds to it. Never
  rewrite it from memory.
- **Soft delete only.** Rows get `deleted_at`. They're never removed.
