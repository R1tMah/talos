// Resume Studio, slice 4: "Download all resumes" (fetch loop, zip name, zip contents) and
// static checks on the purge migration. The database side of purging is in
// tests/db/resume_extras.sql.

import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { pageAll } from "@/lib/pageAll";
import { REUSE_UPLOAD_MS, reuseUpload } from "@/lib/resume";
import { buildResumesZip, fetchAll, resumesZipName, type ZipSource } from "@/lib/resumeZip";
import { crc32 } from "@/lib/zip";

vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({}) }));
const { purgeMessage, purgeOutcome, purgeWhat } = await import("@/lib/resumeData");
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

describe("pageAll (keyset)", () => {
  type R = { id: string };
  const ids = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `k${String(i).padStart(5, "0")}` }));
  /** A table read by "id > after order by id limit size", like the app's queries. */
  const reader = (rows: () => R[], asked: (string | null)[]) => async (after: string | null, size: number) => {
    asked.push(after);
    return { data: rows().filter((r) => after == null || r.id > after).slice(0, size), error: null };
  };

  it("asks page by page after the last key until a short page, and returns every row", async () => {
    const all = ids(2500);
    const asked: (string | null)[] = [];
    expect(await pageAll(reader(() => all, asked), (r) => r.id)).toEqual(all);
    expect(asked).toEqual([null, "k00999", "k01999"]);
  });

  it("asks once more after an exactly full page", async () => {
    const asked: (string | null)[] = [];
    expect(await pageAll(reader(() => ids(1000), asked), (r) => r.id)).toHaveLength(1000);
    expect(asked).toEqual([null, "k00999"]);
  });

  it("a row removed from page one before page two is read doesn't make another row disappear", async () => {
    let rows = ids(1002);
    const asked: (string | null)[] = [];
    const read = reader(() => rows, asked);
    const got = await pageAll(async (after, size) => {
      const page = await read(after, size);
      if (after == null) rows = rows.filter((r) => r.id !== "k00005"); // removed in another tab meanwhile
      return page;
    }, (r) => r.id);
    expect(got!.map((r) => r.id)).toContain("k01000");
    expect(got!.map((r) => r.id)).toContain("k01001");
    expect(got).toHaveLength(1002);
  });

  it("is null when any page fails (never a silently short list)", async () => {
    expect(await pageAll(async (after) => (after ? { data: null, error: { message: "x" } } : { data: ids(1000), error: null }), (r) => r.id)).toBeNull();
  });
});

describe("purgeOutcome", () => {
  const status = (s: Partial<PurgeStatus>): PurgeStatus => ({ removed: 0, rows: [], leftover: 0, orphans: 0, orphanPaths: [], files: 0, ...s });
  const r1 = { id: "r1", deleted_at: "2026-11-27T00:00:00+00:00" };
  const r2 = { id: "r2", deleted_at: "2026-11-27T00:01:00+00:00" };
  const confirmed = { rows: [r1, r2], orphanPaths: ["o1"] };

  it("done when nothing confirmed is left", () => {
    expect(purgeOutcome(confirmed, { skipped: 0 }, status({}))).toEqual({ status: "done", left: 0, skipped: 0 });
  });
  it("a resume removed after the confirm step, or the same one removed again, doesn't count as left over", () => {
    const again = { id: "r1", deleted_at: "2026-11-27T00:05:00+00:00" };
    expect(purgeOutcome(confirmed, { skipped: 1 }, status({ removed: 2, rows: [{ id: "new", deleted_at: r1.deleted_at }, again], files: 2 })))
      .toEqual({ status: "done", left: 0, skipped: 1 });
  });
  it("partial when purged files or confirmed orphans are still stored", () => {
    expect(purgeOutcome(confirmed, { skipped: 0 }, status({ leftover: 1, orphans: 1, orphanPaths: ["o1"], files: 2 })))
      .toEqual({ status: "partial", left: 2, skipped: 0 });
  });
  it("a lost purge response is unknown, never 'nothing was deleted', and counts what's really left", () => {
    // Marked in the database but the response was lost: the rows now show as leftover.
    expect(purgeOutcome(confirmed, null, status({ leftover: 2, files: 2 }))).toEqual({ status: "unknown", left: 2, skipped: null });
    // Never marked: the confirmed removals are still there, unpurged.
    expect(purgeOutcome(confirmed, null, status({ removed: 2, rows: [r1, r2], files: 2 }))).toEqual({ status: "unknown", left: 2, skipped: null });
    expect(purgeOutcome(confirmed, null, null)).toEqual({ status: "unknown", left: null, skipped: null });
  });
});

describe("purgeMessage and purgeWhat", () => {
  it("says files are gone only when nothing confirmed was kept or left", () => {
    expect(purgeMessage({ status: "done", left: 0, skipped: 0 }).text).toMatch(/gone for good/);
    const kept = purgeMessage({ status: "done", left: 0, skipped: 1 });
    expect(kept.text).not.toMatch(/gone for good/);
    expect(kept.text).toMatch(/1 file you confirmed changed since .* so it was kept/);
    expect(purgeMessage({ status: "partial", left: 2, skipped: 0 })).toEqual({ text: "2 files couldn't be deleted yet. Purge again to retry.", error: true });
    expect(purgeMessage({ status: "unknown", left: null, skipped: null }).error).toBe(true);
    expect(purgeMessage({ status: "unknown", left: 0, skipped: null }).text).not.toMatch(/gone for good/);
  });
  it("names removed resumes, leftovers and stray uploads separately", () => {
    expect(purgeWhat({ removed: 1, leftover: 0, orphans: 0 })).toBe("1 removed resume");
    expect(purgeWhat({ removed: 2, leftover: 1, orphans: 3 }))
      .toBe("2 removed resumes, 1 file left from an earlier purge and 3 stray uploads no resume uses");
  });
});

describe("reuseUpload", () => {
  it("Retry reuses an upload for an hour, then uploads again (well before a purge takes it as stray)", () => {
    expect(reuseUpload("a/b.pdf", 0, REUSE_UPLOAD_MS - 1)).toBe("a/b.pdf");
    expect(reuseUpload("a/b.pdf", 0, REUSE_UPLOAD_MS)).toBeNull();
    expect(reuseUpload(null, 0, 0)).toBeNull();
    expect(REUSE_UPLOAD_MS).toBeLessThan(24 * 60 * 60 * 1000);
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
