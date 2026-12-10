import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const root = new URL("../../", import.meta.url).pathname;
const migrationsDir = join(root, "supabase/migrations");

/**
 * A throwaway in-memory Postgres (PGlite) with Supabase's pieces stubbed and the tables the
 * first migration expects. PGlite isn't a dependency of the app: install it outside the
 * repo and point PGLITE_DIR at that folder.
 */
export async function openLocalDb() {
  const dir = process.env.PGLITE_DIR;
  if (!dir) throw new Error("Set PGLITE_DIR to a folder where `npm i @electric-sql/pglite` was run (outside this repo).");
  const entry = createRequire(join(dir, "package.json")).resolve("@electric-sql/pglite");
  const { PGlite } = await import(pathToFileURL(entry).href);

  const db = new PGlite();
  for (const f of ["stubs.sql", "base.sql"]) await db.exec(readFileSync(join(root, "scripts/db-local", f), "utf8"));
  return db;
}

/** Applies the migrations whose file names sort in [from, to), in order. */
export async function applyMigrations(db, { from = "", to = "￿" } = {}) {
  for (const file of readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort()) {
    if (file < from || file >= to) continue;
    // pg_cron and pg_net aren't in PGlite; stubs.sql stands in for what the migrations call.
    const sql = readFileSync(join(migrationsDir, file), "utf8").replace(/^create extension[^;]*;/gim, "");
    try {
      await db.exec(sql);
    } catch (e) {
      throw new Error(`${file}: ${e.message}`);
    }
  }
}

export async function localDb() {
  const db = await openLocalDb();
  await applyMigrations(db);
  return db;
}
