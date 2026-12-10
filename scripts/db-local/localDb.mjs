import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const root = new URL("../../", import.meta.url).pathname;

/**
 * A throwaway in-memory Postgres (PGlite) with Supabase's pieces stubbed and every
 * migration in supabase/migrations applied in order. PGlite isn't a dependency of the
 * app: install it outside the repo and point PGLITE_DIR at that folder.
 */
export async function localDb({ upTo } = {}) {
  const dir = process.env.PGLITE_DIR;
  if (!dir) throw new Error("Set PGLITE_DIR to a folder where `npm i @electric-sql/pglite` was run (outside this repo).");
  const entry = createRequire(join(dir, "package.json")).resolve("@electric-sql/pglite");
  const { PGlite } = await import(pathToFileURL(entry).href);

  const db = new PGlite();
  for (const f of ["stubs.sql", "base.sql"]) await db.exec(readFileSync(join(root, "scripts/db-local", f), "utf8"));
  const migrations = join(root, "supabase/migrations");
  for (const file of readdirSync(migrations).filter((f) => f.endsWith(".sql")).sort()) {
    if (upTo && file > upTo) break;
    const sql = readFileSync(join(migrations, file), "utf8").replace(/^create extension[^;]*;/gim, "");
    try {
      await db.exec(sql);
    } catch (e) {
      throw new Error(`${file}: ${e.message}`);
    }
  }
  return db;
}
