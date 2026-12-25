// The Chrome extension's server side: token, CORS, request checks, the duplicate/branching
// rule, and the two routes with the database faked. Spec "Send this job to TALOS" 5-11.

import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ db: null as unknown, actedAs: [] as string[], disabled: new Set<string>() }));
vi.mock("@/lib/access/accountAccess", () => ({
  accountAccess: async (_db: unknown, userId: string) => ({ disabledAt: state.disabled.has(userId) ? "2026-12-11T00:00:00Z" : null, tokensRevokedAt: null }),
}));
vi.mock("@/utils/supabase/admin", () => ({ createAdminClient: () => state.db }));
// Acting as the token's user: the same fake, with whom it was asked for recorded.
vi.mock("@/utils/supabase/userClient", () => ({ userClient: (id: string) => (state.actedAs.push(id), state.db) }));

import { POST as capture, OPTIONS as captureOptions } from "@/app/api/extension/capture/route";
import { POST as undo } from "@/app/api/extension/undo/route";
import { decide, runCapture, validateCapture, type CaptureInput, type Match } from "@/lib/extension/capture";
import { allowedOrigin, corsHeaders } from "@/lib/extension/cors";
import { runOpenToApply } from "@/lib/extension/runOpenToApply";
import { bearer, hashToken, matchToken, TOKEN_RE } from "@/lib/extension/token";

const TOKEN = `talos_ext_${"ab".repeat(32)}`;
const OTHER = `talos_ext_${"cd".repeat(32)}`;
const EXT = `chrome-extension://${"a".repeat(32)}`;
const JD = "SECRET-JOB-TEXT do not log";

// ---- Token ---------------------------------------------------------------------------------
describe("extension token", () => {
  it("hashes with SHA-256 hex, as the database does", () => {
    expect(hashToken(TOKEN)).toBe(createHash("sha256").update(TOKEN).digest("hex"));
    expect(TOKEN_RE.test(TOKEN)).toBe(true);
  });
  it("reads only a Bearer header", () => {
    expect(bearer(new Request("https://x/", { headers: { authorization: `Bearer ${TOKEN}` } }))).toBe(TOKEN);
    expect(bearer(new Request("https://x/", { headers: { authorization: TOKEN } }))).toBeNull();
    expect(bearer(new Request(`https://x/?token=${TOKEN}`))).toBeNull();
  });
  it("matches a live hash, never a revoked one, a wrong one or a malformed token", () => {
    const rows = [
      { id: "r", user_id: "u1", token_hash: hashToken(OTHER), revoked_at: "2026-11-01" },
      { id: "l", user_id: "u2", token_hash: hashToken(TOKEN), revoked_at: null },
    ];
    expect(matchToken(TOKEN, rows)).toEqual({ id: "l", userId: "u2" });
    expect(matchToken(OTHER, rows)).toBeNull();
    expect(matchToken(`${TOKEN}x`, rows)).toBeNull();
    expect(matchToken(hashToken(TOKEN), rows)).toBeNull();
    expect(matchToken(null, rows)).toBeNull();
    expect(matchToken(TOKEN, [])).toBeNull();
  });
  it("a token row without a user never matches", () => {
    expect(matchToken(TOKEN, [{ id: "l", user_id: "", token_hash: hashToken(TOKEN), revoked_at: null }])).toBeNull();
  });
});

// ---- CORS ----------------------------------------------------------------------------------
describe("extension CORS", () => {
  it("allows only chrome-extension origins", () => {
    expect(allowedOrigin(EXT, "")).toBe(true);
    for (const o of ["https://talos-ap6p.vercel.app", "https://evil.example", "null", `moz-extension://${"a".repeat(32)}`, `chrome-extension://${"z".repeat(32)}`, `${EXT}.evil.com`, null]) {
      expect(allowedOrigin(o, "")).toBe(false);
    }
  });
  it("pins one extension id when TALOS_EXTENSION_ID is set", () => {
    expect(allowedOrigin(EXT, "a".repeat(32))).toBe(true);
    expect(allowedOrigin(`chrome-extension://${"b".repeat(32)}`, "a".repeat(32))).toBe(false);
  });
  it("echoes the origin, never a wildcard, never credentials", () => {
    const h = corsHeaders(EXT, "");
    expect(h["Access-Control-Allow-Origin"]).toBe(EXT);
    expect(Object.values(h)).not.toContain("*");
    expect(h).not.toHaveProperty("Access-Control-Allow-Credentials");
    expect(corsHeaders("https://evil.example", "")).toEqual({ Vary: "Origin" });
  });
  it("answers a preflight from the extension with 204 and from elsewhere with 403", async () => {
    expect((await captureOptions(new Request("https://t/api/extension/capture", { method: "OPTIONS", headers: { origin: EXT } }))).status).toBe(204);
    const bad = await captureOptions(new Request("https://t/api/extension/capture", { method: "OPTIONS", headers: { origin: "https://evil.example" } }));
    expect(bad.status).toBe(403);
    expect(bad.headers.get("access-control-allow-origin")).toBeNull();
  });
  it("the proxy lets /api/extension/* through without a session", () => {
    const src = readFileSync(new URL("../../utils/supabase/middleware.ts", import.meta.url), "utf8");
    expect(src).toMatch(/pathname\.startsWith\("\/api\/extension\/"\)\) return supabaseResponse/);
  });
});

// ---- Request checks ----------------------------------------------------------------------------
const good = { action: "to_apply", company: " Stripe ", role: "SWE ", url: " https://stripe.com/jobs/1?gh_src=x ", job_description: `  ${JD}\n` };

describe("validateCapture", () => {
  it("trims company, role and link but keeps the description exactly", () => {
    const v = validateCapture(good);
    expect(v.ok && v.input).toEqual({
      action: "to_apply", company: "Stripe", role: "SWE", url: "https://stripe.com/jobs/1?gh_src=x", job_description: `  ${JD}\n`,
      location: "", employment_type: "", reminder_date: null, to_apply_id: null, confirm_replace_reminder: null, update_existing_description: null, expected_to_apply_id: null,
    });
  });
  it.each([
    [{ ...good, action: "delete" }],
    [{ ...good, company: "  " }],
    [{ ...good, role: "" }],
    [{ ...good, url: "javascript:alert(1)" }],
    [{ ...good, url: `https://x.com/${"a".repeat(2100)}` }],
    [{ ...good, job_description: "x".repeat(200_001) }],
    [{ ...good, reminder_date: "2026-02-30" }],
    [{ ...good, reminder_date: "tomorrow" }],
    [{ ...good, confirm_replace_reminder: "yes" }],
    [{ ...good, to_apply_id: "not-an-id" }],
    [null],
    [[1]],
  ])("refuses %j", (b) => expect(validateCapture(b).ok).toBe(false));
  it("takes a picked date and an empty one as none", () => {
    const a = validateCapture({ ...good, reminder_date: "2026-12-05" });
    expect(a.ok && a.input.reminder_date).toBe("2026-12-05");
    const b = validateCapture({ ...good, reminder_date: "" });
    expect(b.ok && b.input.reminder_date).toBeNull();
  });
});

// ---- Branching --------------------------------------------------------------------------------
const m = (kind: Match["kind"], id: string, same_link = false): Match => ({ kind, id, company: "Stripe", position: "SWE", same_link, has_description: false, description_version: EMPTY_MD5 });
const EMPTY_MD5 = "d41d8cd98f00b204e9800998ecf8427e";

describe("decide", () => {
  it("to-apply: nothing matching is new; anything matching is already saved", () => {
    expect(decide("to_apply", [])).toEqual({ kind: "new_to_apply" });
    expect(decide("to_apply", [m("to_apply", "t")])).toMatchObject({ kind: "exists", match: { id: "t" } });
    expect(decide("to_apply", [m("to_apply", "t"), m("application", "a")])).toMatchObject({ kind: "exists", match: { id: "a" } });
  });
  it("a same-link match wins over a company-and-role one", () => {
    expect(decide("to_apply", [m("application", "a"), m("to_apply", "t", true)])).toMatchObject({ match: { id: "t" } });
  });
  it("applied: a same-link to-apply item is moved even when another application has the same company and role", () => {
    expect(decide("applied", [m("application", "old"), m("to_apply", "t", true)])).toMatchObject({ kind: "apply_to_apply", match: { id: "t" } });
    expect(decide("applied", [m("application", "a", true), m("to_apply", "t")])).toMatchObject({ kind: "exists", match: { id: "a" } });
  });
  it("applied: a matching application is already saved, a to-apply item is moved, else new", () => {
    expect(decide("applied", [m("to_apply", "t"), m("application", "a")])).toMatchObject({ kind: "exists", match: { id: "a" } });
    expect(decide("applied", [m("to_apply", "t")])).toMatchObject({ kind: "apply_to_apply", match: { id: "t" } });
    expect(decide("applied", [])).toEqual({ kind: "new_application" });
  });
});

// ---- runCapture with the database faked ----------------------------------------------------------
type Call = { fn: string; args: Record<string, unknown> };
const URL1 = "https://stripe.com/jobs/1";
/** A Match as the rows behind it: same_link means the posting's link is the capture's (URL1). */
const rowOf = (x: Match & { link?: string }) => ({
  id: x.id, company: x.company, position: x.position, posting_url: x.link ?? (x.same_link ? URL1 : null),
  job_description: x.has_description ? "Saved description" : null, application_id: null, deleted_at: null,
});

/** answers.matches: the live rows the capture rule will find (or an Error for a failed read). */
function fakeDb(answers: Record<string, unknown>, tokens = [
  { id: "other", user_id: "user-other", token_hash: hashToken(OTHER), revoked_at: null as string | null },
  { id: "tok", user_id: "user-tok", token_hash: hashToken(TOKEN), revoked_at: null as string | null },
]) {
  const calls: Call[] = [];
  const updates: Record<string, unknown>[] = [];
  const inserts: { table: string; row: Record<string, unknown> }[] = [];
  const found = answers.matches;
  const table = (t: string) => {
    if (found instanceof Error) return { data: null, error: { code: "XX000" } };
    const ms = (found ?? []) as Match[];
    return { data: ms.filter((x) => (t === "applications") === (x.kind === "application")).map(rowOf), error: null };
  };
  const db = {
    rpc: async (fn: string, args: Record<string, unknown>) => {
      calls.push({ fn, args });
      const a = answers[fn];
      return a instanceof Error ? { data: null, error: { code: "XX000", message: JD } } : { data: a ?? null, error: null };
    },
    from: (t: string) => {
      if (t === "extension_capture_actions") {
        return { insert: async (row: Record<string, unknown>) => (inserts.push({ table: t, row }), { error: answers.link_fails ? { code: "42501" } : null }) };
      }
      if (t === "applications" || t === "application_reminders") {
        let ids: string[] | null = null;
        const q = {
          select: () => q, is: () => q, order: () => q, limit: () => q, gt: () => q,
          in: (_c: string, v: string[]) => ((ids = v), q),
          then: (ok: (v: unknown) => unknown) => {
            const out = table(t);
            return Promise.resolve(ok(ids && out.data ? { ...out, data: out.data.filter((r) => ids!.includes(r.id)) } : out));
          },
        };
        return q;
      }
      expect(t).toBe("extension_tokens");
      const b = {
        select: () => b,
        is: async () => ({ data: tokens.filter((r) => r.revoked_at == null), error: null }),
        update: (p: Record<string, unknown>) => (updates.push(p), { eq: async () => ({ error: null }) }),
      };
      return b;
    },
  };
  return { db, calls, updates, inserts };
}

const input = (over: Partial<CaptureInput> = {}): CaptureInput => ({
  action: "to_apply", company: "Stripe", role: "SWE", url: "https://stripe.com/jobs/1", job_description: JD,
  location: "", employment_type: "",
  reminder_date: null, to_apply_id: null, confirm_replace_reminder: null, update_existing_description: null, expected_to_apply_id: null, ...over,
});
const savedRow = { status: "saved", action_id: "11111111-1111-1111-1111-111111111111", row: { kind: "to_apply", id: "t1", company: "Stripe", position: "SWE" }, reminder_set: false };

describe("runCapture", () => {
  it("adds a to-apply item through extension_save_to_apply with the text as sent, tool extension", async () => {
    const f = fakeDb({ matches: [], extension_save_to_apply: savedRow });
    const out = await runCapture(f.db as never, input({ reminder_date: "2026-12-05" }));
    expect(out).toMatchObject({ http: 200, body: { status: "saved", action_id: savedRow.action_id, row: { kind: "to_apply", role: "SWE" } } });
    expect(f.calls[0]).toEqual({ fn: "extension_save_to_apply", args: { p_company: "Stripe", p_position: "SWE", p_url: "https://stripe.com/jobs/1", p_jd: JD, p_remind_on: "2026-12-05", p_tool: "extension" } });
    expect(JSON.stringify(out.body)).not.toContain("SECRET-JOB-TEXT");
  });
  it("a picked to-apply item takes the save directly, with no matching", async () => {
    const T = "33333333-3333-4333-8333-333333333333";
    const row = { kind: "to_apply", id: T, company: "Stripe", position: "SWE" };
    const f = fakeDb({ extension_attach_to_apply: { status: "saved", action_id: "c", row, description_kept: false, reminder: "set" } });
    const out = await runCapture(f.db as never, input({ to_apply_id: T, reminder_date: "2026-12-20" }));
    expect(f.calls).toEqual([{ fn: "extension_attach_to_apply", args: { p_id: T, p_url: "https://stripe.com/jobs/1", p_jd: JD, p_remind_on: "2026-12-20", p_tool: "extension" } }]);
    expect(out.body).toMatchObject({ status: "saved", action_id: "c", reminder: "set", row: { id: T } });
    const g = fakeDb({ extension_mark_applied: { status: "confirm_reminder", existing: { id: "r", due_date: "2026-12-01" } } });
    const asked = await runCapture(g.db as never, input({ action: "applied", to_apply_id: T, reminder_date: "2026-12-20" }));
    expect(g.calls.map((c) => c.fn)).toEqual(["extension_mark_applied"]);
    expect(g.calls[0].args).toMatchObject({ p_reminder_id: T });
    expect(asked.body).toMatchObject({ status: "confirm_reminder", to_apply_id: T });
  });
  it("nothing new for a picked item is unchanged, with no Undo", async () => {
    const T = "33333333-3333-4333-8333-333333333333";
    const f = fakeDb({ extension_attach_to_apply: { status: "unchanged", action_id: null, row: { kind: "to_apply", id: T, company: "Stripe", position: "SWE" }, description_kept: true, reminder: "none" } });
    expect((await runCapture(f.db as never, input({ to_apply_id: T }))).body).toMatchObject({ status: "unchanged", action_id: null, description_kept: true });
  });
  it("a picked item applied or dismissed meanwhile says so, and nothing was saved", async () => {
    const f = fakeDb({ extension_attach_to_apply: { status: "not_found" } });
    const out = await runCapture(f.db as never, input({ to_apply_id: "33333333-3333-4333-8333-333333333333" }));
    expect(out).toEqual({ http: 409, body: { status: "changed", error: expect.stringMatching(/^That to-apply item was applied, dismissed or removed/) } });
  });
  it("lists open to-apply items through extension_open_to_apply, and a failed read is an error", async () => {
    const rows = [{ id: "t1", company: "Stripe", position: "SWE", noted_date: "2026-12-10" }];
    const f = fakeDb({ extension_open_to_apply: rows });
    expect(await runOpenToApply(f.db as never)).toEqual({ http: 200, body: { status: "ok", items: rows } });
    expect(f.calls.map((c) => c.fn)).toEqual(["extension_open_to_apply"]);
    const g = fakeDb({ extension_open_to_apply: new Error("x") });
    expect((await runOpenToApply(g.db as never)).http).toBe(500);
  });

  it("a duplicate returns already saved and writes nothing", async () => {
    const f = fakeDb({ matches: [m("application", "a1")] });
    const out = await runCapture(f.db as never, input());
    expect(out.body).toEqual({ status: "exists", row: { kind: "application", id: "a1", company: "Stripe", role: "SWE" }, match: "possible", has_description: false, description_version: EMPTY_MD5 });
    expect(f.calls).toEqual([]);
  });
  it("asked to, a duplicate's description is updated through set_*_job_description", async () => {
    const f = fakeDb({ matches: [m("to_apply", "t1")], set_reminder_job_description: { status: "saved", action_id: "a" } });
    const out = await runCapture(f.db as never, input({ update_existing_description: { id: "t1", description_version: EMPTY_MD5 } }));
    expect(out.body).toMatchObject({ status: "updated", action_id: "a" });
    expect(f.calls[0]).toEqual({ fn: "set_reminder_job_description", args: { p_reminder_id: "t1", p_text: JD, p_tool: "extension" } });
  });
  it("mark applied moves a matching to-apply item, or creates a new application", async () => {
    const app = { status: "saved", action_id: "b", row: { kind: "application", id: "a1", company: "Stripe", position: "SWE" }, reminder: "none", description_kept: true, from_to_apply: true };
    const f = fakeDb({ matches: [m("to_apply", "t1")], extension_mark_applied: app });
    const out = await runCapture(f.db as never, input({ action: "applied" }));
    expect(f.calls[0].args.p_reminder_id).toBe("t1");
    expect(out.body).toMatchObject({ status: "saved", description_kept: true, from_to_apply: true });
    const g = fakeDb({ matches: [], extension_mark_applied: app, set_opportunity_details: { status: "saved", action_id: "d2" } });
    await runCapture(g.db as never, input({ action: "applied", confirm_replace_reminder: { id: "r", due_date: "2026-12-01" } }));
    expect(g.calls[0].args).toMatchObject({ p_reminder_id: null, p_replace_reminder_id: "r", p_replace_due: "2026-12-01" });
  });
  it("an approved description update applies only to the row shown, in the state shown, and never creates a job", async () => {
    // A description was added in TALOS meanwhile: ask again, write nothing.
    const a = fakeDb({ matches: [{ ...m("to_apply", "t1"), has_description: true }] });
    expect((await runCapture(a.db as never, input({ update_existing_description: { id: "t1", description_version: EMPTY_MD5 } }))).body).toMatchObject({ status: "exists", has_description: true });
    expect(a.calls).toEqual([]);
    // A different row now matches: ask again.
    const b = fakeDb({ matches: [m("application", "a9")] });
    expect((await runCapture(b.db as never, input({ update_existing_description: { id: "t1", description_version: EMPTY_MD5 } }))).body).toMatchObject({ status: "exists", row: { id: "a9" } });
    expect(b.calls).toEqual([]);
    // The row is gone: 409, and no new job.
    const c = fakeDb({ matches: [] });
    expect((await runCapture(c.db as never, input({ update_existing_description: { id: "t1", description_version: EMPTY_MD5 } }))).http).toBe(409);
    expect(c.calls).toEqual([]);
  });
  it("already saved with a picked date says the reminder wasn't set", async () => {
    const f = fakeDb({ matches: [m("application", "a1")] });
    expect((await runCapture(f.db as never, input({ action: "applied", reminder_date: "2026-12-09" }))).body).toMatchObject({ status: "exists", reminder_not_set: true });
  });
  it("approvals must name the row or reminder shown", () => {
    expect(validateCapture({ ...good, update_existing_description: true }).ok).toBe(false);
    expect(validateCapture({ ...good, confirm_replace_reminder: true }).ok).toBe(false);
    const id = "22222222-2222-2222-2222-222222222222";
    const v = validateCapture({ ...good, confirm_replace_reminder: { id, due_date: "2026-12-01" }, update_existing_description: { id, description_version: EMPTY_MD5 }, expected_to_apply_id: id });
    expect(v.ok && [v.input.confirm_replace_reminder, v.input.update_existing_description]).toEqual([{ id, due_date: "2026-12-01" }, { id, description_version: EMPTY_MD5 }]);
  });
  it("a reminder question names its to-apply item, and answers apply only to that item, still open", async () => {
    const q = fakeDb({ matches: [m("to_apply", "t1")], extension_mark_applied: { status: "confirm_reminder", existing: { id: "r", due_date: "2026-12-01" } } });
    expect((await runCapture(q.db as never, input({ action: "applied", reminder_date: "2026-12-09" }))).body).toMatchObject({ status: "confirm_reminder", to_apply_id: "t1" });
    // The item was dismissed meanwhile: Replace writes nothing, never a new application.
    const gone = fakeDb({ matches: [] });
    const out = await runCapture(gone.db as never, input({ action: "applied", reminder_date: "2026-12-09", confirm_replace_reminder: { id: "r", due_date: "2026-12-01" }, expected_to_apply_id: "t1" }));
    expect(out).toMatchObject({ http: 409, body: { status: "changed" } });
    expect(gone.calls).toEqual([]);
    // Keep current reminder on another item than the one asked about: nothing written.
    const other = fakeDb({ matches: [m("to_apply", "t2")] });
    expect((await runCapture(other.db as never, input({ action: "applied", expected_to_apply_id: "t1" }))).http).toBe(409);
    expect(other.calls).toEqual([]);
    // A replace approval without the item is refused outright.
    expect(validateCapture({ ...good, action: "applied", confirm_replace_reminder: { id: "22222222-2222-2222-2222-222222222222", due_date: null } }).ok).toBe(false);
  });
  it("finds a duplicate by the capture rule: the same link written differently is an exact match", async () => {
    const f = fakeDb({ matches: [{ ...m("to_apply", "t9"), company: "Other", position: "Other", link: "http://www.stripe.com/jobs/1/#apply" }] });
    const out = await runCapture(f.db as never, input());
    expect(out.body).toMatchObject({ status: "exists", match: "exact", row: { id: "t9" } });
    expect(f.calls).toEqual([]);
  });
  it("the same company and role with extra spaces or another case is a possible match", async () => {
    const f = fakeDb({ matches: [{ ...m("application", "a3"), company: " stripe ", position: "swe" }] });
    expect((await runCapture(f.db as never, input({ company: "Stripe", role: "SWE" }))).body).toMatchObject({ status: "exists", match: "possible" });
  });
  it("a new job's location and employment type are saved as the extension and linked to the capture's Undo", async () => {
    const f = fakeDb({ matches: [], extension_save_to_apply: savedRow, set_opportunity_details: { status: "saved", action_id: "d1" } });
    const out = await runCapture(f.db as never, input({ location: "Denver, CO", employment_type: "Part-time" }));
    expect(f.calls[1]).toEqual({ fn: "set_opportunity_details", args: { p_record_id: "t1", p_location: "Denver, CO", p_employment_type: "Part-time", p_tool: "extension" } });
    expect(f.inserts).toEqual([{ table: "extension_capture_actions", row: { action_id: "d1", capture_action_id: savedRow.action_id } }]);
    expect(out.body).toMatchObject({ status: "saved", action_id: savedRow.action_id, details: "saved" });
  });
  it("details that can't be linked to the capture are undone, so Undo never leaves them behind; the job is kept", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const f = fakeDb({ matches: [], extension_save_to_apply: savedRow, set_opportunity_details: { status: "saved", action_id: "d1" }, extension_undo: { status: "done" }, link_fails: true });
    const out = await runCapture(f.db as never, input({ location: "Denver, CO" }));
    expect(f.calls.map((c) => c.fn)).toEqual(["extension_save_to_apply", "set_opportunity_details", "extension_undo"]);
    expect(f.calls[2].args).toEqual({ p_action_id: "d1" });
    expect(out.body).toMatchObject({ status: "saved", details: "not_saved" });
    const g = fakeDb({ matches: [], extension_save_to_apply: savedRow, set_opportunity_details: new Error("x") });
    expect((await runCapture(g.db as never, input({ employment_type: "Seasonal" }))).body).toMatchObject({ status: "saved", details: "not_saved" });
    spy.mockRestore();
  });
  it("details go only onto a new job: not onto a to-apply item being applied, nor without any", async () => {
    const app = { status: "saved", action_id: "b", row: { kind: "application", id: "a1", company: "Stripe", position: "SWE" }, reminder: "none", from_to_apply: true };
    const f = fakeDb({ matches: [m("to_apply", "t1")], extension_mark_applied: app });
    await runCapture(f.db as never, input({ action: "applied", location: "Denver, CO" }));
    expect(f.calls.map((c) => c.fn)).toEqual(["extension_mark_applied"]);
    const g = fakeDb({ matches: [], extension_mark_applied: app, set_opportunity_details: { status: "saved", action_id: "d2" } });
    expect((await runCapture(g.db as never, input({ action: "applied", location: "Denver, CO" }))).body).toMatchObject({ details: "saved" });
    const h = fakeDb({ matches: [], extension_save_to_apply: savedRow });
    const out = await runCapture(h.db as never, input());
    expect(h.calls.map((c) => c.fn)).toEqual(["extension_save_to_apply"]);
    expect(out.body).not.toHaveProperty("details");
  });
  it("a failed lookup before any write says nothing was saved", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const f = fakeDb({ matches: new Error("x") });
    expect(await runCapture(f.db as never, input())).toMatchObject({ http: 500, body: { status: "error" } });
    spy.mockRestore();
  });
  it("passes a reminder confirmation question back", async () => {
    const f = fakeDb({ matches: [], extension_mark_applied: { status: "confirm_reminder", existing: { id: "r", due_date: "2026-12-01" } } });
    expect((await runCapture(f.db as never, input({ action: "applied", reminder_date: "2026-12-09" }))).body).toEqual({ status: "confirm_reminder", existing: { id: "r", due_date: "2026-12-01" } });
  });
  it("a failed write is reported as unknown (it may have committed), and nothing logged contains the job text", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const f = fakeDb({ matches: [], extension_save_to_apply: new Error("x") });
    const out = await runCapture(f.db as never, input());
    expect(out).toMatchObject({ http: 502, body: { status: "unknown" } });
    expect(JSON.stringify(spy.mock.calls)).not.toContain("SECRET-JOB-TEXT");
    spy.mockRestore();
  });
});

// ---- Routes ---------------------------------------------------------------------------------------
const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request(`https://talos.example/api/extension/${path}`, { method: "POST", headers: { "content-type": "application/json", origin: EXT, ...headers }, body: JSON.stringify(body) });

describe("routes", () => {
  let env: string | undefined;
  beforeEach(() => {
    env = process.env.TALOS_EXTENSION_ID;
    delete process.env.TALOS_EXTENSION_ID;
  });
  afterEach(() => {
    if (env !== undefined) process.env.TALOS_EXTENSION_ID = env;
  });

  it("rejects no token and a revoked token with 401, writing nothing", async () => {
    const f = fakeDb({}, [{ id: "tok", user_id: "user-tok", token_hash: hashToken(TOKEN), revoked_at: "2026-11-30" }]);
    state.db = f.db;
    expect((await capture(post("capture", good))).status).toBe(401);
    expect((await capture(post("capture", good, { authorization: `Bearer ${TOKEN}` }))).status).toBe(401);
    expect((await undo(post("undo", { action_id: "11111111-1111-1111-1111-111111111111" }, { authorization: `Bearer ${TOKEN}` }))).status).toBe(401);
    expect(f.calls).toEqual([]);
  });
  it("a live token of a disabled account is refused with 403, writing nothing", async () => {
    const f = fakeDb({ matches: [], extension_save_to_apply: savedRow });
    state.db = f.db;
    state.disabled.add("user-tok");
    try {
      const res = await capture(post("capture", good, { authorization: `Bearer ${TOKEN}` }));
      expect(res.status).toBe(403);
      expect(f.calls).toEqual([]);
    } finally {
      state.disabled.clear();
    }
  });
  it("an unreadable token store is a 503 (fail closed), not a bad token", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const f = fakeDb({});
    (f.db as { from: unknown }).from = () => {
      const b = { select: () => b, is: async () => ({ data: null, error: { code: "08006" } }) };
      return b;
    };
    state.db = f.db;
    expect((await capture(post("capture", good, { authorization: `Bearer ${TOKEN}` }))).status).toBe(503);
    expect(f.calls).toEqual([]);
    spy.mockRestore();
  });
  it("refuses a web page origin even with a good token", async () => {
    const f = fakeDb({});
    state.db = f.db;
    expect((await capture(post("capture", good, { authorization: `Bearer ${TOKEN}`, origin: "https://evil.example" }))).status).toBe(403);
    expect(f.calls).toEqual([]);
  });
  it("saves with a live token as the token's user, stamps last_used_at, and answers with CORS headers", async () => {
    const f = fakeDb({ matches: [], extension_save_to_apply: savedRow });
    state.db = f.db;
    state.actedAs = [];
    const res = await capture(post("capture", good, { authorization: `Bearer ${TOKEN}` }));
    expect(res.status).toBe(200);
    expect(state.actedAs).toEqual(["user-tok"]);
    expect(res.headers.get("access-control-allow-origin")).toBe(EXT);
    expect(await res.json()).toMatchObject({ status: "saved", action_id: savedRow.action_id });
    expect(f.updates).toHaveLength(1);
  });
  it("a bad request is a 400", async () => {
    state.db = fakeDb({}).db;
    expect((await capture(post("capture", { ...good, company: "" }, { authorization: `Bearer ${TOKEN}` }))).status).toBe(400);
  });
  it("undo goes through extension_undo and refuses another tool's action", async () => {
    const f = fakeDb({ extension_undo: { status: "done", undone: 3 } });
    state.db = f.db;
    const id = "11111111-1111-1111-1111-111111111111";
    const res = await undo(post("undo", { action_id: id }, { authorization: `Bearer ${TOKEN}` }));
    expect(await res.json()).toEqual({ status: "undone" });
    expect(f.calls).toEqual([{ fn: "extension_undo", args: { p_action_id: id } }]);
    state.db = fakeDb({ extension_undo: { status: "not_extension" } }).db;
    expect((await undo(post("undo", { action_id: id }, { authorization: `Bearer ${TOKEN}` }))).status).toBe(403);
    expect((await undo(post("undo", { action_id: "last" }, { authorization: `Bearer ${TOKEN}` }))).status).toBe(400);
  });
});
