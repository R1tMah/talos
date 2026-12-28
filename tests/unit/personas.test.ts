import { describe, expect, it } from "vitest";
import { PERSONAS } from "../../scripts/personas/PERSONAS.mjs";
import { personaEmail } from "../../scripts/personas/personaEmail.mjs";
import { personaWriter } from "../../scripts/personas/personaWriter.mjs";
import { resetPersonaAccount } from "../../scripts/personas/resetPersonaAccount.mjs";

const USER = "9e9e9e9e-0000-4000-8000-000000000001";
const OWNER = "440421a2-aa8b-4990-875e-f1433dd8be01";

const fakeDb = (answer: unknown) => {
  const uploads: { bucket: string; path: string; bytes: Uint8Array; type: string }[] = [];
  return {
    uploads,
    rpc: async () => answer,
    rows: async () => [],
    upload: async (bucket: string, path: string, bytes: Uint8Array, type: string) => {
      uploads.push({ bucket, path, bytes, type });
    },
  };
};

describe("personaWriter", () => {
  it("stops on a write the database refused, naming it and why", async () => {
    const w = personaWriter(fakeDb({ status: "invalid", detail: "Pick a kind of contact." }), { userId: USER, today: "2026-12-25" });
    await expect(w.save("add_contact", {})).rejects.toThrow("add_contact answered invalid: Pick a kind of contact.");
    expect(w.calls).toEqual({});
  });

  it("takes the answers it's told are fine, and counts each write", async () => {
    const w = personaWriter(fakeDb({ status: "unchanged" }), { userId: USER, today: "2026-12-25" });
    await expect(w.save("set_tab_archived", {})).rejects.toThrow();
    await w.save("set_tab_archived", {}, ["saved", "unchanged"]);
    await w.save("set_tab_archived", {}, ["saved", "unchanged"]);
    expect(w.calls).toEqual({ set_tab_archived: 2 });
  });

  it("counts days from the persona's today, across a month", () => {
    const w = personaWriter(fakeDb(null), { userId: USER, today: "2026-12-25" });
    expect([w.day(-25), w.day(0), w.day(7)]).toEqual(["2026-11-30", "2026-12-25", "2027-01-01"]);
  });

  it("uploads a PDF into the persona's own folder", async () => {
    const db = fakeDb(null);
    const path = await personaWriter(db, { userId: USER, today: "2026-12-25" }).upload("documents", "doc-1", "Resume (Dec)");
    expect(path).toMatch(new RegExp(`^${USER}/doc-1/[0-9a-f-]{36}$`));
    expect(db.uploads[0].type).toBe("application/pdf");
    expect(new TextDecoder().decode(db.uploads[0].bytes.slice(0, 5))).toBe("%PDF-");
  });
});

describe("resetPersonaAccount", () => {
  const steps = () => {
    const done: string[] = [];
    return {
      done,
      storagePaths: async () => [{ bucket: "documents", path: `${USER}/a/1` }, { bucket: "job-attachments", path: `${USER}/b/2` }],
      removeFiles: async (bucket: string, paths: string[]) => void done.push(`files ${bucket} ${paths.length}`),
      deleteAccountRows: async () => (done.push("rows"), { applications: 3, contacts: 2 }),
      deleteUser: async (id: string) => void done.push(`user ${id}`),
    };
  };

  it("refuses the owner and a missing id before touching anything", async () => {
    for (const id of [OWNER, OWNER.toUpperCase(), undefined, "", "not-a-uuid"]) {
      const db = steps();
      await expect(resetPersonaAccount(db, id as string)).rejects.toThrow(/Refusing/);
      expect(db.done).toEqual([]);
    }
  });

  it("deletes the files, then the rows, then the sign-in", async () => {
    const db = steps();
    expect(await resetPersonaAccount(db, USER)).toEqual({ rows: 5, files: 2 });
    expect(db.done).toEqual(["files documents 1", "files job-attachments 1", "rows", `user ${USER}`]);
  });
});

describe("PERSONAS", () => {
  it("are the six 9I accounts and 10F's two Weight ones, each with its own 9i- email and a real timezone", () => {
    expect(PERSONAS.map((p: { name: string }) => p.name)).toEqual(["fresh", "nontech", "swe", "dupes", "noai", "other", "weight-empty", "weight-history"]);
    for (const p of PERSONAS) {
      expect(personaEmail(p.name)).toBe(`9i-${p.name}@talos.app`);
      expect(() => new Intl.DateTimeFormat("en-US", { timeZone: p.timezone })).not.toThrow();
      expect(p.test.length).toBeGreaterThan(20);
    }
  });
});
