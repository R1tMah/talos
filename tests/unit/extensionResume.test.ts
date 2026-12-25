// The resume hand-off: a job saved from the extension gets the next resume PDF downloaded from
// Overleaf. The extension's pure helpers (extension/resumeWatch.js) and what
// /api/extension/resume does after the token check (lib/extension/resume.ts).

import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@/utils/supabase/admin", () => ({ createAdminClient: () => state.db }));
vi.mock("@/utils/supabase/userClient", () => ({ userClient: () => state.db }));
vi.mock("@/lib/access/accountAccess", () => ({ accountAccess: async () => ({ disabledAt: null, tokensRevokedAt: null }) }));

import { POST } from "@/app/api/extension/resume/route";
import { hashToken } from "@/lib/extension/token";
import { isOverleaf, jobPageUrl, liveTarget, looksLikePdf, modeOnInstall, notificationAction, overleafPdfUrl, resumeEndpoint, resumeMode, resumeNote, resumeSource, targetFrom, TARGET_MS } from "../../extension/resumeWatch.js";
import { isPdf, MAX_RESUME_BYTES, resumeTarget, runResumeAttach } from "@/lib/extension/resume";
import type { ExtensionDb } from "@/lib/extension/token";

const ID = "3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";
const APP = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]); // %PDF-1.7

describe("resumeWatch (extension)", () => {
  it("knows Overleaf by host, over https only", () => {
    for (const u of ["https://www.overleaf.com/download/project/1/build/2/output/output.pdf", "https://overleaf.com/x.pdf", "https://compiles.overleafusercontent.com/a.pdf"]) {
      expect(isOverleaf(u), u).toBe(true);
    }
    for (const u of ["http://www.overleaf.com/x.pdf", "https://overleaf.com.evil.example/x.pdf", "https://evil-overleaf.com/x.pdf", "https://user:pw@www.overleaf.com/x.pdf", "not a url", null]) {
      expect(isOverleaf(u), String(u)).toBe(false);
    }
  });

  it("takes only finished PDF downloads from Overleaf, preferring the address after redirects", () => {
    const url = "https://www.overleaf.com/download/project/1/output.pdf";
    expect(overleafPdfUrl({ state: "complete", url, mime: "application/pdf" })).toBe(url);
    expect(overleafPdfUrl({ state: "complete", url: "https://www.overleaf.com/x", finalUrl: "https://compiles.overleafusercontent.com/y", filename: "/Users/me/Downloads/resume.PDF" }))
      .toBe("https://compiles.overleafusercontent.com/y");
    expect(overleafPdfUrl({ state: "in_progress", url, mime: "application/pdf" })).toBeNull();
    expect(overleafPdfUrl({ state: "complete", url, mime: "application/zip", filename: "project.zip" })).toBeNull();
    expect(overleafPdfUrl({ state: "complete", url: "https://example.com/resume.pdf", mime: "application/pdf" })).toBeNull();
    // A redirect away from Overleaf isn't followed with the owner's Overleaf sign-in.
    expect(overleafPdfUrl({ state: "complete", url, finalUrl: "https://example.com/r.pdf", mime: "application/pdf" })).toBeNull();
    expect(overleafPdfUrl(undefined)).toBeNull();
  });

  it("a saved job waits for its resume for 2 hours", () => {
    const t = targetFrom({ kind: "to_apply", id: ID, company: "Stripe", role: "SWE Intern" }, 1_000);
    expect(liveTarget(t, 1_000 + TARGET_MS)).toEqual({ kind: "to_apply", id: ID, company: "Stripe", role: "SWE Intern", at: 1_000 });
    expect(liveTarget(t, 1_000 + TARGET_MS + 1)).toBeNull();
    expect(liveTarget(t, 999)).toBeNull();
    expect(liveTarget({ ...t, kind: "reminder" }, 1_000)).toBeNull();
    expect(liveTarget({ ...t, id: "../x" }, 1_000)).toBeNull();
    expect(liveTarget(undefined, 1_000)).toBeNull();
  });

  it("checks the PDF signature and builds the TALOS address", () => {
    expect(looksLikePdf(PDF)).toBe(true);
    expect(looksLikePdf(new TextEncoder().encode("<html>sign in</html>"))).toBe(false);
    expect(resumeEndpoint("http://localhost:3000", { kind: "application", id: APP })).toBe(`http://localhost:3000/api/extension/resume?kind=application&id=${APP}`);
  });
});

describe("Attach resumes setting (extension 0.4.2)", () => {
  const overleaf = { state: "complete", url: "https://www.overleaf.com/download/project/1/output.pdf", mime: "application/pdf" };
  const web = { state: "complete", url: "https://cdn.example.org/files/resume.pdf", mime: "application/pdf" };

  it("is off unless turned on; an install updated from before 0.4.2 keeps attaching Overleaf PDFs", () => {
    expect(resumeMode(undefined)).toBe("off");
    expect(resumeMode("everything")).toBe("off");
    expect(resumeMode("any")).toBe("any");
    expect(modeOnInstall("install", undefined)).toBeNull();
    expect(modeOnInstall("update", undefined)).toBe("overleaf");
    // A choice already made is never changed by an update.
    expect(modeOnInstall("update", "off")).toBeNull();
    expect(modeOnInstall("update", "any")).toBeNull();
  });

  it("off reads nothing; Overleaf only is exactly the 0.4.0 rule", () => {
    expect(resumeSource(overleaf, "off")).toBeNull();
    expect(resumeSource(overleaf, "overleaf")).toEqual({ kind: "overleaf", url: overleaf.url });
    expect(resumeSource(web, "overleaf")).toBeNull();
    for (const item of [overleaf, web, { ...web, url: "blob:https://x/1" }]) {
      expect(resumeSource(item, "overleaf")?.url ?? null).toBe(overleafPdfUrl(item));
    }
  });

  it("any PDF: other sites are fetched without the Overleaf sign-in; a PDF with no fetchable address is unreadable", () => {
    expect(resumeSource(overleaf, "any")).toEqual({ kind: "overleaf", url: overleaf.url });
    expect(resumeSource(web, "any")).toEqual({ kind: "web", url: web.url, from: "cdn.example.org" });
    // Redirected off Overleaf: fetched as any other site, so no Overleaf cookies follow it.
    expect(resumeSource({ ...overleaf, finalUrl: "https://example.com/r.pdf" }, "any")).toMatchObject({ kind: "web", from: "example.com" });
    expect(resumeSource({ state: "complete", url: "http://intranet.example/cv.PDF", filename: "/Downloads/cv.PDF" }, "any")).toMatchObject({ kind: "web" });
    for (const url of ["blob:https://builder.example/123", "data:application/pdf;base64,JVBERi0=", "file:///Users/me/cv.pdf", "https://user:pw@example.com/cv.pdf"]) {
      expect(resumeSource({ state: "complete", url, mime: "application/pdf" }, "any"), url).toEqual({ kind: "unreadable", from: "" });
    }
  });

  it("only finished PDF downloads count, in every mode", () => {
    for (const mode of ["overleaf", "any"]) {
      expect(resumeSource({ ...web, state: "in_progress" }, mode)).toBeNull();
      expect(resumeSource({ ...overleaf, state: "interrupted" }, mode)).toBeNull();
      expect(resumeSource({ state: "complete", url: "https://example.com/statement.zip", mime: "application/zip", filename: "statement.zip" }, mode)).toBeNull();
      expect(resumeSource(undefined, mode)).toBeNull();
    }
  });

  it("says what will happen after a save, and nothing when off", () => {
    expect(resumeNote("overleaf")).toBe("Your next resume PDF downloaded from Overleaf in the next 2 hours attaches to this job.");
    expect(resumeNote("any")).toMatch(/next PDF download in the next 2 hours/);
    expect(resumeNote("off")).toBe("");
  });

  it("a notification's button is Undo (stored as before 0.4.2) or opening the job in TALOS", () => {
    expect(notificationAction("act-1")).toEqual({ undo: "act-1" });
    expect(notificationAction({ open: `http://localhost:3000/tabs/applications/${APP}` })).toEqual({ open: `http://localhost:3000/tabs/applications/${APP}` });
    expect(notificationAction({ open: "javascript:alert(1)" })).toBeNull();
    expect(notificationAction(undefined)).toBeNull();
    expect(jobPageUrl("https://t4l0s.vercel.app", { kind: "application", id: APP })).toBe(`https://t4l0s.vercel.app/tabs/applications/${APP}`);
    expect(jobPageUrl("https://t4l0s.vercel.app", { kind: "to_apply", id: ID })).toBe(`https://t4l0s.vercel.app/tabs/applications/to-apply/${ID}`);
  });
});

type Call = { what: string; args: unknown };

function fakeDb(opts: { reminder?: { application_id: string | null; deleted_at: string | null } | null; upload?: { name: string } | null; attach?: unknown; attachError?: { code: string } } = {}) {
  const calls: Call[] = [];
  const db = {
    from(table: string) {
      const q = {
        select: () => q,
        eq: (k: string, v: unknown) => (calls.push({ what: `${table}.${k}`, args: v }), q),
        maybeSingle: async () => ({ data: opts.reminder === undefined ? { application_id: null, deleted_at: null } : opts.reminder, error: null }),
      };
      return q;
    },
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string, body: Uint8Array, o: unknown) => {
          calls.push({ what: `upload:${bucket}`, args: { path, bytes: body.length, o } });
          return { data: {}, error: opts.upload ?? null };
        },
      }),
    },
    rpc: async (fn: string, args: Record<string, unknown>) => {
      calls.push({ what: `rpc:${fn}`, args });
      return { data: opts.attach === undefined ? { status: "saved", action_id: "act-1", row: { pdf_name: "ritvik_mahapatra_resume_12_09_2026_Stripe.pdf" } } : opts.attach, error: opts.attachError ?? null };
    },
  };
  return { db: db as unknown as ExtensionDb, calls };
}

const USER = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";
const pathOf = (calls: Call[]) => (calls.find((c) => c.what === "upload:resumes")?.args as { path: string }).path;

describe("runResumeAttach (server)", () => {
  it("reads the job from the query", () => {
    expect(resumeTarget(`https://t/api/extension/resume?kind=to_apply&id=${ID}`)).toEqual({ kind: "to_apply", id: ID });
    expect(resumeTarget(`https://t/api/extension/resume?kind=reminder&id=${ID}`)).toBeNull();
    expect(resumeTarget("https://t/api/extension/resume?kind=application&id=nope")).toBeNull();
    expect(isPdf(PDF)).toBe(true);
  });

  it("attaches to an application: uploads to the user's folder for it, then attach_resume_pdf as the extension's write", async () => {
    const f = fakeDb();
    const out = await runResumeAttach(f.db, USER, { kind: "application", id: APP }, PDF);
    expect(out).toEqual({ http: 200, body: { status: "saved", action_id: "act-1", pdf_name: "ritvik_mahapatra_resume_12_09_2026_Stripe.pdf" } });
    expect(pathOf(f.calls)).toMatch(new RegExp(`^${USER}/${APP}/[0-9a-f-]{36}\\.pdf$`));
    expect(f.calls.find((c) => c.what === "upload:resumes")?.args).toMatchObject({ bytes: PDF.length, o: { contentType: "application/pdf", upsert: false } });
    expect(f.calls.find((c) => c.what === "rpc:attach_resume_pdf")?.args).toEqual({ p_application_id: APP, p_reminder_id: null, p_path: pathOf(f.calls), p_tool: "extension" });
  });

  it("attaches to a to-apply item, or to its application once it's been applied to", async () => {
    const open = fakeDb();
    await runResumeAttach(open.db, USER, { kind: "to_apply", id: ID }, PDF);
    expect(open.calls.find((c) => c.what === "rpc:attach_resume_pdf")?.args).toMatchObject({ p_application_id: null, p_reminder_id: ID });
    expect(pathOf(open.calls).startsWith(`${USER}/${ID}/`)).toBe(true);

    const applied = fakeDb({ reminder: { application_id: APP, deleted_at: null } });
    await runResumeAttach(applied.db, USER, { kind: "to_apply", id: ID }, PDF);
    expect(applied.calls.find((c) => c.what === "rpc:attach_resume_pdf")?.args).toMatchObject({ p_application_id: APP, p_reminder_id: null });
    expect(pathOf(applied.calls).startsWith(`${USER}/${APP}/`)).toBe(true);
  });

  it("a removed to-apply item attaches nothing", async () => {
    for (const reminder of [null, { application_id: null, deleted_at: "2026-12-09T00:00:00Z" }]) {
      const f = fakeDb({ reminder });
      expect(await runResumeAttach(f.db, USER, { kind: "to_apply", id: ID }, PDF)).toMatchObject({ http: 409, body: { status: "changed" } });
      expect(f.calls.some((c) => c.what.startsWith("upload") || c.what.startsWith("rpc"))).toBe(false);
    }
  });

  it("refuses a missing job, a non-PDF and an oversized PDF before uploading", async () => {
    const big = new Uint8Array(MAX_RESUME_BYTES + 1);
    big.set(PDF);
    for (const [target, bytes] of [[null, PDF], [{ kind: "application", id: APP }, new TextEncoder().encode("<html>")], [{ kind: "application", id: APP }, big]] as const) {
      const f = fakeDb();
      expect(await runResumeAttach(f.db, USER, target, bytes)).toMatchObject({ http: 400, body: { status: "invalid" } });
      expect(f.calls).toEqual([]);
    }
  });

  it("a failed upload attached nothing; a lost attach reply is unknown, never 'not attached'", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const up = fakeDb({ upload: { name: "StorageError" } });
    expect(await runResumeAttach(up.db, USER, { kind: "application", id: APP }, PDF)).toMatchObject({ http: 500, body: { status: "error" } });
    expect(up.calls.some((c) => c.what.startsWith("rpc"))).toBe(false);
    const lost = fakeDb({ attach: null, attachError: { code: "57014" } });
    expect(await runResumeAttach(lost.db, USER, { kind: "application", id: APP }, PDF)).toMatchObject({ http: 502, body: { status: "unknown" } });
    err.mockRestore();
  });

  it("passes attach_resume_pdf's refusals on", async () => {
    const f = fakeDb({ attach: { status: "invalid", detail: "The PDF must be at most 5 MB." } });
    expect(await runResumeAttach(f.db, USER, { kind: "application", id: APP }, PDF)).toEqual({ http: 400, body: { status: "invalid", error: "The PDF must be at most 5 MB." } });
    const gone = fakeDb({ attach: { status: "not_found" } });
    expect(await runResumeAttach(gone.db, USER, { kind: "application", id: APP }, PDF)).toMatchObject({ http: 409, body: { status: "changed" } });
  });
});

describe("POST /api/extension/resume", () => {
  const TOKEN = `talos_ext_${"ab".repeat(32)}`;
  const send = (body: Uint8Array<ArrayBuffer>, headers: Record<string, string> = {}) =>
    POST(new Request(`https://talos.example/api/extension/resume?kind=application&id=${APP}`, {
      method: "POST", headers: { "content-type": "application/pdf", origin: "chrome-extension://abcdefghijklmnopabcdefghijklmnop", ...headers }, body,
    }));
  const withTokens = (f: ReturnType<typeof fakeDb>, revokedAt: string | null = null) => {
    const inner = f.db as unknown as { from: (t: string) => unknown };
    const from = inner.from;
    const rows: Record<string, unknown>[] = [{ id: "tok", user_id: "user-tok", token_hash: hashToken(TOKEN), revoked_at: revokedAt }];
    inner.from = (t: string) => {
      if (t !== "extension_tokens") return from(t);
      const b = { select: () => b, is: async (col: string, v: unknown) => ({ data: rows.filter((r) => r[col] === v), error: null }), update: () => ({ eq: async () => ({ error: null }) }) };
      return b;
    };
    return f;
  };

  it("without a token: 401, and nothing uploaded", async () => {
    const f = withTokens(fakeDb());
    state.db = f.db;
    expect((await send(PDF)).status).toBe(401);
    expect(f.calls).toEqual([]);
  });

  it("with a token revoked in Settings: 401, and nothing uploaded", async () => {
    const f = withTokens(fakeDb(), "2026-12-25T10:00:00Z");
    state.db = f.db;
    const res = await send(PDF, { authorization: `Bearer ${TOKEN}` });
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ status: "unauthorized" });
    expect(f.calls).toEqual([]);
  });

  it("with the token: the PDF's bytes arrive as sent and are attached", async () => {
    const f = withTokens(fakeDb());
    state.db = f.db;
    const res = await send(PDF, { authorization: `Bearer ${TOKEN}` });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: "saved", action_id: "act-1" });
    expect(f.calls.find((c) => c.what === "upload:resumes")?.args).toMatchObject({ bytes: PDF.length });
  });

  it("over 5 MB is refused before anything is read into TALOS", async () => {
    const f = withTokens(fakeDb());
    state.db = f.db;
    const big = new Uint8Array(MAX_RESUME_BYTES + 1);
    big.set(PDF);
    expect((await send(big, { authorization: `Bearer ${TOKEN}` })).status).toBe(413);
    expect(f.calls).toEqual([]);
  });
});
