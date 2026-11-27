// Resume Studio, slice 4: "Download all resumes" (fetch loop, zip name, zip contents) and
// static checks on the purge migration. The database side of purging is in
// tests/db/resume_extras.sql.

import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { pageAll } from "@/lib/pageAll";
import { buildResumesZip, fetchAll, resumesZipName, type ZipSource } from "@/lib/resumeZip";
import { crc32 } from "@/lib/zip";

vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({}) }));
const { purgeOutcome } = await import("@/lib/resumeData");
type PurgeStatus = import("@/lib/resumeData").PurgeStatus;

const enc = new TextEncoder();
const files: ZipSource[] = [1, 2, 3, 4, 5].map((i) => ({
  id: `id${i}`,
  name: `ritvik_mahapatra_resume_11_2${i}_2026_co${i}.pdf`,
  path: `parent/${i}.pdf`,
  created: `2026-11-2${i}T10:00:00Z`,
}));
const bytes = (path: string) => enc.encode(`%PDF ${path}`);

/** Names and bytes in a store-only zip, read through its central directory. */
function entries(z: Uint8Array): { name: string; data: string; crcOk: boolean }[] {
  const v = new DataView(z.buffer, z.byteOffset, z.byteLength);
  const eocd = z.length - 22;
  const n = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const out = [];
  for (let i = 0; i < n; i++) {
    const crc = v.getUint32(p + 16, true);
    const size = v.getUint32(p + 24, true);
    const nlen = v.getUint16(p + 28, true);
    const at = v.getUint32(p + 42, true);
    const name = new TextDecoder().decode(z.subarray(p + 46, p + 46 + nlen));
    const start = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true);
    const data = z.subarray(start, start + size);
    out.push({ name, data: new TextDecoder().decode(data), crcOk: crc32(data) === crc });
    p += 46 + nlen;
  }
  return out;
}

describe("resumesZipName", () => {
  it("is ritvik_mahapatra_resumes_MM_DD_YYYY.zip for the owner's day", () => {
    expect(resumesZipName("2026-11-26")).toBe("ritvik_mahapatra_resumes_11_26_2026.zip");
    expect(resumesZipName("2026-03-04")).toBe("ritvik_mahapatra_resumes_03_04_2026.zip");
  });
});

describe("fetchAll", () => {
  it("fetches every file and reports progress up to N of N", async () => {
    const seen: string[] = [];
    const out = await fetchAll(files, async (p) => bytes(p), (x) => seen.push(`${x.done} of ${x.total}`));
    expect(out.failed).toEqual([]);
    expect(out.got.size).toBe(5);
    expect(seen[0]).toBe("0 of 5");
    expect(seen.at(-1)).toBe("5 of 5");
    expect(seen).toHaveLength(6);
  });

  it("records each failure (null or thrown) instead of skipping it, in list order", async () => {
    const out = await fetchAll(
      files,
      async (p) => {
        if (p === "parent/2.pdf") throw new Error("network");
        return p === "parent/4.pdf" ? null : bytes(p);
      },
      () => {},
    );
    expect(out.failed.map((f) => f.id)).toEqual(["id2", "id4"]);
    expect([...out.got.keys()].sort()).toEqual(["id1", "id3", "id5"]);
  });

  it("Retry fetches only the failed files, keeping the ones already fetched", async () => {
    const first = await fetchAll(files, async (p) => (p === "parent/3.pdf" ? null : bytes(p)), () => {});
    const asked: string[] = [];
    const seen: string[] = [];
    const again = await fetchAll(files, async (p) => (asked.push(p), bytes(p)), (x) => seen.push(`${x.done} of ${x.total}`), first.got);
    expect(asked).toEqual(["parent/3.pdf"]);
    expect(again.failed).toEqual([]);
    expect(again.got.size).toBe(5);
    expect(seen[0]).toBe("4 of 5");
  });

  it("does nothing for an empty list", async () => {
    const out = await fetchAll([], async () => bytes("x"), () => {});
    expect(out).toEqual({ got: new Map(), failed: [] });
  });
});

describe("buildResumesZip", () => {
  it("holds each fetched file under its saved name, in list order", async () => {
    const got = new Map(files.map((f) => [f.id, bytes(f.path)]));
    const z = new Uint8Array(await buildResumesZip(files, got).arrayBuffer());
    const e = entries(z);
    expect(e.map((x) => x.name)).toEqual(files.map((f) => f.name));
    expect(e.map((x) => x.data)).toEqual(files.map((f) => `%PDF ${f.path}`));
    expect(e.every((x) => x.crcOk)).toBe(true);
  });

  it("Download the rest: leaves out only the files that failed", async () => {
    const got = new Map(files.filter((f) => f.id !== "id2").map((f) => [f.id, bytes(f.path)]));
    const z = new Uint8Array(await buildResumesZip(files, got).arrayBuffer());
    expect(entries(z).map((x) => x.name)).toEqual(files.filter((f) => f.id !== "id2").map((f) => f.name));
  });

  it("never writes two files under one name", async () => {
    const twins = [files[0], { ...files[1], name: files[0].name }];
    const got = new Map(twins.map((f) => [f.id, bytes(f.path)]));
    const z = new Uint8Array(await buildResumesZip(twins, got).arrayBuffer());
    expect(entries(z).map((x) => x.name)).toEqual([files[0].name, files[0].name.replace(/\.pdf$/, "_2.pdf")]);
  });
});

describe("pageAll", () => {
  it("asks page by page until a short page, and returns every row", async () => {
    const all = Array.from({ length: 2500 }, (_, i) => i);
    const asked: [number, number][] = [];
    const got = await pageAll(async (from, to) => (asked.push([from, to]), { data: all.slice(from, to + 1), error: null }));
    expect(got).toEqual(all);
    expect(asked).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
  });
  it("asks once more after an exactly full page", async () => {
    const all = Array.from({ length: 1000 }, (_, i) => i);
    const asked: number[] = [];
    expect(await pageAll(async (from, to) => (asked.push(from), { data: all.slice(from, to + 1), error: null }))).toHaveLength(1000);
    expect(asked).toEqual([0, 1000]);
  });
  it("is null when any page fails (never a silently short list)", async () => {
    expect(await pageAll(async (from) => (from ? { data: null, error: { message: "x" } } : { data: Array(1000).fill(1), error: null }))).toBeNull();
  });
});

describe("purgeOutcome", () => {
  const status = (s: Partial<PurgeStatus>): PurgeStatus => ({ removed: 0, ids: [], leftover: 0, orphans: 0, orphanPaths: [], files: 0, ...s });
  const confirmed = { ids: ["r1", "r2"], orphanPaths: ["o1"] };

  it("done when nothing confirmed is left", () => {
    expect(purgeOutcome(confirmed, true, status({}))).toEqual({ status: "done", left: 0 });
  });
  it("a resume removed after the confirm step doesn't count as left over", () => {
    expect(purgeOutcome(confirmed, true, status({ removed: 1, ids: ["new"], files: 1 }))).toEqual({ status: "done", left: 0 });
  });
  it("partial when purged files or confirmed orphans are still stored", () => {
    expect(purgeOutcome(confirmed, true, status({ leftover: 1, orphans: 1, orphanPaths: ["o1"], files: 2 }))).toEqual({ status: "partial", left: 2 });
  });
  it("a lost purge response is unknown, never 'nothing was deleted', and counts what's really left", () => {
    // Marked in the database but the response was lost: the rows now show as leftover.
    expect(purgeOutcome(confirmed, false, status({ leftover: 2, files: 2 }))).toEqual({ status: "unknown", left: 2 });
    // Never marked: the confirmed rows are still removed and unpurged.
    expect(purgeOutcome(confirmed, false, status({ removed: 2, ids: ["r1", "r2"], files: 2 }))).toEqual({ status: "unknown", left: 2 });
    expect(purgeOutcome(confirmed, false, null)).toEqual({ status: "unknown", left: null });
  });
});

describe("purge migration (static)", () => {
  const sql = readFileSync(new URL("../../supabase/migrations/20261126110000_resume_extras.sql", import.meta.url), "utf8");
  const code = sql.replace(/--.*$/gm, "");

  it("doesn't redefine undoable_table or grant DELETE on a table", () => {
    expect(code).not.toMatch(/function\s+public\.undoable_table/i);
    expect(code).not.toMatch(/grant[^;]*\bdelete\b[^;]*\bon\s+(table\s+)?public\./i);
  });

  it("adds a Storage delete policy only for the resumes bucket, for the owner, for purged rows or old orphans", () => {
    const m = code.match(/create policy resumes_owner_purge on storage\.objects for delete to authenticated([\s\S]*?);/);
    expect(m).not.toBeNull();
    const body = m![1];
    expect(body).toContain("bucket_id = 'resumes'");
    expect(body).toContain("(select public.is_owner())");
    expect(body).toContain("pdf_purged_at is not null");
    expect(body).toContain("interval '24 hours'");
    expect(body).toContain("not exists");
  });

  it("functions are security invoker (no security definer)", () => {
    expect(code).not.toMatch(/security\s+definer/i);
  });
});
