// scripts/snapshot-counts.mjs: the code that reads a real project never writes, the Supabase
// reader pages through every row and file, and compare fails on each kind of loss. The PGlite
// end-to-end run is scripts/check-snapshot-counts.mjs (npm run db:checks).

import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compareSnapshots } from "../../scripts/snapshot/compareSnapshots.mjs";
import { supabaseReader } from "../../scripts/snapshot/supabaseReader.mjs";
import { takeSnapshot } from "../../scripts/snapshot/takeSnapshot.mjs";
import { snapshotTables } from "../../scripts/snapshot/snapshotTables.mjs";

const ME = "0e0e0e0e-0e0e-4e0e-8e0e-0e0e0e0e0e0e";
const root = new URL("../../scripts/", import.meta.url).pathname;

describe("read-only", () => {
  const files = ["snapshot-counts.mjs", ...readdirSync(`${root}snapshot`).map((f) => `snapshot/${f}`)];
  it.each(files)("%s calls no write and runs no writing SQL", (f) => {
    const code = readFileSync(`${root}${f}`, "utf8")
      .split("\n")
      .filter((l) => !/^\s*(\/\/|\*|\/\*\*)/.test(l))
      .join("\n");
    expect(code).not.toMatch(/\.(insert|update|upsert|delete|rpc|upload|move|copy|remove|createBucket|updateBucket|emptyBucket|deleteBucket|createSignedUploadUrl)\s*\(/);
    expect(code).not.toMatch(/\b(insert|update|delete|truncate|drop|alter|grant|create)\s+(into|from|table|public\.|on|or)\b/i);
  });
});

type Rows = Record<string, Record<string, unknown>[]>;
type Item = { name: string; id: string | null };

/** A Supabase client stand-in that serves `rows` and `files`, 1000 at a time, and records each call. */
function fakeClient(rows: Rows, files: Record<string, Record<string, Item[]>>, missing: string[] = []) {
  const calls: string[] = [];
  return {
    calls,
    from(table: string) {
      const q: Record<string, unknown> = {};
      let user: string | null = null;
      q.select = () => q;
      q.eq = (_c: string, v: string) => ((user = v), q);
      q.order = () => q;
      q.range = async (from: number, to: number) => {
        calls.push(`${table} ${from}-${to}`);
        if (missing.includes(table)) return { data: null, error: { code: "PGRST205", message: "not found" } };
        const all = (rows[table] ?? []).filter((r) => user === null || r.user_id === user);
        return { data: all.slice(from, to + 1), error: null };
      };
      return q;
    },
    storage: {
      listBuckets: async () => ({ data: Object.keys(files).map((id) => ({ id })), error: null }),
      from: (bucket: string) => ({
        list: async (prefix: string, { limit, offset }: { limit: number; offset: number }) => {
          calls.push(`list ${bucket}/${prefix} ${offset}`);
          return { data: (files[bucket][prefix] ?? []).slice(offset, offset + limit), error: null };
        },
      }),
    },
  };
}

const reminders = Array.from({ length: 2500 }, (_, i) => ({
  id: `r${String(i).padStart(5, "0")}`, user_id: ME, created_at: "2026-12-01T00:00:00+00:00", deleted_at: i < 10 ? "2026-12-02T00:00:00+00:00" : null,
}));

describe("supabaseReader", () => {
  it("reads every page, every folder, and marks a table that isn't there yet", async () => {
    const files = {
      resumes: {
        "": [{ name: ME, id: null }],
        [ME]: [{ name: "app1", id: null }, ...Array.from({ length: 1200 }, (_, i) => ({ name: `f${i}`, id: `o${i}` }))],
        [`${ME}/app1`]: [{ name: "a.pdf", id: "x" }],
      },
    };
    const client = fakeClient({ reminders }, files, ["contacts"]);
    const snap = await takeSnapshot(supabaseReader(client, "example.supabase.co"));
    expect(snap.tables.reminders.users[ME]).toMatchObject({ live: 2490, deleted: 10 });
    expect(Object.keys(snap.tables.reminders.users[ME].refs)).toHaveLength(2500);
    expect(snap.tables.contacts).toEqual({ missing: true });
    expect(snap.storage[ME]).toMatchObject({ count: 1201, buckets: { resumes: 1201 } });
    expect(client.calls).toContain("reminders 2000-2999");
    expect(client.calls).toContain(`list resumes/${ME} 1000`);
  });

  it("finds a user's file from before per-user folders through the row that names it", async () => {
    const path = "11111111-1111-4111-8111-111111111111/old.pdf";
    const rows = { application_resumes: [{ id: "a1", user_id: ME, created_at: "2026-12-01T00:00:00+00:00", deleted_at: null, pdf_path: path }] };
    const files = { resumes: { [ME]: [], "11111111-1111-4111-8111-111111111111": [{ name: "old.pdf", id: "x" }] } };
    const snap = await takeSnapshot(supabaseReader(fakeClient(rows, files), "example.supabase.co"), { user: ME });
    expect(snap.storage[ME]).toMatchObject({ count: 1, buckets: { resumes: 1 } });
  });
});

describe("compareSnapshots", () => {
  const snap = async (rows: Rows) => takeSnapshot(supabaseReader(fakeClient(rows, {}), "example.supabase.co"));
  const row = { id: "r1", user_id: ME, created_at: "2026-12-01T00:00:00+00:00", deleted_at: null };

  it("passes the same data, and notes an added row", async () => {
    const a = await snap({ reminders: [row] });
    expect(compareSnapshots(a, await snap({ reminders: [row] }))).toMatchObject({ ok: true, problems: [] });
    const b = compareSnapshots(a, await snap({ reminders: [row, { ...row, id: "r2" }] }));
    expect(b.ok).toBe(true);
    expect(b.notes.join()).toContain("1 row(s) added");
  });

  it.each([
    ["lost", []],
    ["changed reference", [{ ...row, created_at: "2026-12-02T00:00:00+00:00" }]],
    ["soft-deleted since", [{ ...row, deleted_at: "2026-12-03T00:00:00+00:00" }]],
  ])("fails on a row %s", async (words, after) => {
    const out = compareSnapshots(await snap({ reminders: [row] }), await snap({ reminders: after }));
    expect(out.ok).toBe(false);
    expect(out.problems.join()).toContain(words);
  });

  it("refuses snapshots from different sources", async () => {
    const a = await snap({});
    expect(compareSnapshots(a, { ...a, source: "other.supabase.co" }).ok).toBe(false);
  });

  it("covers every table a Phase 9 migration created", () => {
    const names = snapshotTables.map((t: { name: string }) => t.name);
    for (const t of ["application_status_stages", "opportunity_details", "documents", "document_versions", "opportunity_documents",
      "interview_events", "interview_event_changes", "prep_activity_types", "prep_entries", "contacts", "contact_opportunities",
      "contact_interactions"]) expect(names).toContain(t);
  });

  it("covers Weight's records", () => {
    const names = snapshotTables.map((t: { name: string }) => t.name);
    for (const t of ["weights", "notes", "phases", "breaks"]) expect(names).toContain(t);
  });
});
