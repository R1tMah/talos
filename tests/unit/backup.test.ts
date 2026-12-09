// Download backup stays complete: every table the migrations create is either read into the
// backup or excluded with a reason, and the file says what isn't in it.

import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BACKUP_EXCLUDED } from "@/lib/backupExcluded";
import { backupFile } from "@/lib/backupFile";
import { BACKUP_TABLES } from "@/lib/backupTables";

const ROOT = new URL("../../", import.meta.url).pathname;
const read = (p: string) => readFileSync(`${ROOT}${p}`, "utf8");
const migrations = readdirSync(`${ROOT}supabase/migrations`).filter((f) => f.endsWith(".sql")).sort();

// The first tables predate the migrations, which only grant on them and give them policies.
function migrationTables() {
  const tables = new Set<string>();
  for (const f of migrations) {
    const sql = read(`supabase/migrations/${f}`).replace(/--.*$/gm, "");
    for (const m of sql.matchAll(
      /create table (?:if not exists )?public\.(\w+)|create policy \w+ on public\.(\w+)|alter table (?:if exists )?(?:only )?public\.(\w+) enable row level security/gi,
    )) tables.add((m[1] ?? m[2] ?? m[3]).toLowerCase());
    for (const m of sql.matchAll(/alter table (?:if exists )?public\.(\w+) rename to (\w+)/gi)) {
      tables.delete(m[1].toLowerCase());
      tables.add(m[2].toLowerCase());
    }
    for (const m of sql.matchAll(/drop table (?:if exists )?public\.(\w+)/gi)) tables.delete(m[1].toLowerCase());
  }
  return tables;
}

describe("backup completeness", () => {
  const tables = migrationTables();
  const included = new Set<string>(BACKUP_TABLES);
  const excluded = new Set(Object.keys(BACKUP_EXCLUDED));

  it("finds the tables the migrations create", () => {
    expect(tables.size).toBeGreaterThan(60);
    for (const t of ["settings", "weights", "food_log", "seasons", "future_letters", "daily_targets"]) expect(tables).toContain(t);
  });

  it("every table is backed up or excluded with a reason (add a new table to lib/backupTables.ts or lib/backupExcluded.ts)", () => {
    expect([...tables].filter((t) => !included.has(t) && !excluded.has(t))).toEqual([]);
  });

  it("no table is both, listed twice, or gone from the migrations", () => {
    expect([...included].filter((t) => excluded.has(t))).toEqual([]);
    expect(included.size).toBe(BACKUP_TABLES.length);
    expect([...included, ...excluded].filter((t) => !tables.has(t))).toEqual([]);
    for (const [t, why] of Object.entries(BACKUP_EXCLUDED)) expect(why.trim().length, t).toBeGreaterThan(20);
  });

  it("reads exactly the future_letters columns the owner's session may select", () => {
    const grants = migrations.flatMap((f) => [...read(`supabase/migrations/${f}`).matchAll(/grant select \(([^)]*)\) on public\.future_letters to authenticated/g)]);
    const granted = grants.at(-1)![1].split(",").map((c) => c.trim());
    expect(granted).not.toContain("body");
    const selected = read("lib/backup.ts").match(/allRows\("future_letters", "([^"]+)"\)/)![1].split(",").map((c) => c.trim());
    expect(selected.sort()).toEqual(granted.sort());
  });
});

describe("backup file", () => {
  const full = () => new Map<string, Record<string, unknown>[] | null>(BACKUP_TABLES.map((t) => [t, []]));
  const at = new Date("2026-12-09T12:00:00Z");

  it("has the metadata: time, latest migration, counts, exclusions with reasons, and no restore", () => {
    const rows = full();
    rows.set("weights", [{ id: "a" }, { id: "b", deleted_at: "2026-12-01" }]);
    const out = backupFile(rows, at, "20261208200000_template_line_fit");
    expect(out.exported_at).toBe("2026-12-09T12:00:00.000Z");
    expect(out.latest_migration).toBe("20261208200000_template_line_fit");
    expect(out.counts.weights).toBe(2);
    expect(Object.keys(out.counts)).toEqual([...BACKUP_TABLES]);
    expect(Object.keys(out.tables)).toEqual([...BACKUP_TABLES]);
    expect(out.excluded.map((e) => e.table).sort()).toEqual(Object.keys(BACKUP_EXCLUDED).sort());
    expect(out.excluded.every((e) => e.why)).toBe(true);
    expect(out.failed).toEqual([]);
    expect(out.restore).toMatch(/no restore/);
  });

  it("names a table whose read failed instead of dropping it silently", () => {
    const rows = full();
    rows.set("seasons", null);
    const out = backupFile(rows, at, "x");
    expect(out.failed.map((f) => f.table)).toEqual(["seasons"]);
    expect(out.tables).not.toHaveProperty("seasons");
    expect(out.counts).not.toHaveProperty("seasons");
  });

  it("says how many sealed letters' bodies are left out", () => {
    const rows = full();
    rows.set("future_letters", [{ id: "a", body: "hi" }, { id: "b", body: null }, { id: "c", body: null }]);
    expect(backupFile(rows, at, "x").left_out[0]).toMatch(/^future_letters\.body of 2 sealed letters/);
    rows.set("future_letters", [{ id: "a", body: "hi" }]);
    expect(backupFile(rows, at, "x").left_out.join()).not.toMatch(/sealed/);
  });
});
