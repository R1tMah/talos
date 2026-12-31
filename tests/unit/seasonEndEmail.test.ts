// The end-of-season email (/api/email/season-end, lib/email/seasonEndEmail.ts): no Season text
// in what's sent, one send per season and end date even when ticks overlap, a failed send tried
// again, disabled accounts skipped, and the owner-only preview and test send that record nothing.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { seasonEndEmail } from "@/lib/email/seasonEndEmail";

type Row = Record<string, unknown>;

const PLAN = "PLAN-TEXT: run a marathon and call mom";
const UPDATE = "UPDATE-TEXT: knee hurts, slowing down";
const REVIEW = "REVIEW-TEXT: it went fine";
const U1 = "11111111-1111-4111-8111-111111111111";
const OWNER = "22222222-2222-4222-8222-222222222222";
const DISABLED = "33333333-3333-4333-8333-333333333333";
const S1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

let tables: Record<string, Row[]>;
let due: Row[];
let signedIn: string | null;

function table(name: string, scope: string | null) {
  const all = () => (tables[name] ??= []);
  const q = (filters: ((r: Row) => boolean)[], patch?: Row, wantRows = false) => {
    const pick = () => all().filter((r) => (scope ? r.user_id === scope : true) && filters.every((f) => f(r)));
    const self = {
      select: () => q(filters, patch, true),
      eq: (c: string, v: unknown) => q([...filters, (r) => r[c] === v], patch, wantRows),
      is: (c: string, v: unknown) => q([...filters, (r) => (r[c] ?? null) === v], patch, wantRows),
      not: (c: string, _op: string, v: unknown) => q([...filters, (r) => (r[c] ?? null) !== v], patch, wantRows),
      update: (p: Row) => q(filters, p, wantRows),
      upsert: async (row: Row) => {
        const hit = all().some((r) => r.user_id === row.user_id && r.season_id === row.season_id && r.ends_on === row.ends_on);
        if (!hit) all().push({ ...row, emailed_at: null, nudged_at: null, recap_seen_at: null, last_error: null });
        return { error: null };
      },
      maybeSingle: async () => ({ data: pick()[0] ?? null, error: null }),
      single: async () => (pick()[0] ? { data: pick()[0], error: null } : { data: null, error: { message: "none" } }),
      then: (ok: (v: unknown) => unknown) => {
        const rows = pick();
        if (patch) for (const r of rows) Object.assign(r, patch);
        return Promise.resolve({ data: wantRows || !patch ? rows.map((r) => ({ ...r })) : null, error: null }).then(ok);
      },
    };
    return self;
  };
  return q([]);
}

const dbFor = (scope: string | null) => ({
  from: (t: string) => table(t, scope),
  rpc: async (fn: string) => {
    if (fn === "season_end_email_due") return { data: due.map((r) => ({ ...r })), error: null };
    if (fn === "is_owner") return { data: scope === OWNER, error: null };
    return { data: null, error: { message: `no ${fn}` } };
  },
  auth: { admin: { getUserById: async (id: string) => ({ data: { user: { id, email: `${id.slice(0, 2)}@example.com` } }, error: null }) } },
});

vi.mock("@/utils/supabase/admin", () => ({ createAdminClient: () => dbFor(null) }));
vi.mock("@/lib/agent/server", () => ({ sessionUser: async () => (signedIn ? { db: dbFor(signedIn), userId: signedIn } : null) }));
const sendEmail = vi.fn(async (_m: { to: string; subject: string; text: string; html: string }) => {});
vi.mock("@/lib/email/send", () => ({ sendEmail: (m: { to: string; subject: string; text: string; html: string }) => sendEmail(m) }));
vi.mock("@/lib/errors/logCaught", () => ({ logCaught: async () => {} }));

const { POST } = await import("@/app/api/email/season-end/route");
const asCron = () => new Request("https://talos.app/api/email/season-end", { method: "POST", body: "{}", headers: { authorization: "Bearer cron-secret" } });
const asUser = (body: unknown) => new Request("https://talos.app/api/email/season-end", { method: "POST", body: JSON.stringify(body) });
const dueRow = (user: string, kind = "first") => ({ user_id: user, season_id: S1, season_name: "Fall 2026", starts_on: "2026-09-01", ends_on: "2026-12-20", kind, today: "2026-12-21" });
const noSeasonText = (s: string) => {
  for (const t of [PLAN, UPDATE, REVIEW, "PLAN-TEXT", "UPDATE-TEXT", "REVIEW-TEXT"]) expect(s).not.toContain(t);
};

beforeEach(() => {
  process.env.WATCH_CRON_SECRET = "cron-secret";
  signedIn = null;
  tables = {
    seasons: [
      { id: S1, user_id: U1, name: "Fall 2026", plan: PLAN, starts_on: "2026-09-01", ends_on: "2026-12-20", deleted_at: null },
      { id: S1, user_id: OWNER, name: "Fall 2026", plan: PLAN, starts_on: "2026-09-01", ends_on: "2026-12-20", deleted_at: null },
    ],
    season_notes: [{ season_id: S1, user_id: U1, body: UPDATE }, { season_id: S1, user_id: U1, body: REVIEW, label: "Review" }],
    settings: [{ id: 1, user_id: OWNER, timezone: "America/New_York" }],
    season_endings: [],
    account_access: [{ user_id: DISABLED, disabled_at: "2026-12-01T00:00:00Z" }],
  };
  due = [dueRow(U1), dueRow(DISABLED)];
  sendEmail.mockReset();
  sendEmail.mockImplementation(async () => {});
});

describe("seasonEndEmail", () => {
  it("says the name, the dates, one line and the recap link", () => {
    const m = seasonEndEmail({ name: "Fall 2026", startsOn: "2026-09-01", endsOn: "2026-12-20" }, { today: "2026-12-21", kind: "first", appUrl: "https://talos.app" });
    expect(m.subject).toBe("Fall 2026 ended yesterday");
    expect(m.text).toContain("Sep 1 – Dec 20, 2026");
    expect(m.text).toContain("Fall 2026 ended yesterday. Open TALOS to look back.");
    expect(m.html).toContain('href="https://talos.app/tabs/long-term/recap"');
    const later = seasonEndEmail({ name: "Fall 2026", startsOn: null, endsOn: "2026-12-20" }, { today: "2026-12-24", kind: "nudge", appUrl: null });
    expect(later.subject).toBe("Looking back at Fall 2026");
    expect(later.text).toContain("ended on Dec 20, 2026");
  });
  it("escapes the name in the HTML", () => {
    const m = seasonEndEmail({ name: "<b>Me & you</b>", startsOn: null, endsOn: "2026-12-20" }, { today: "2026-12-21", kind: "first", appUrl: null });
    expect(m.html).toContain("&lt;b&gt;Me &amp; you&lt;/b&gt;");
    expect(m.html).not.toContain("<b>Me");
  });
});

describe("/api/email/season-end from the cron", () => {
  it("sends once to each due user, never a disabled one, with no Season text", async () => {
    const res = await POST(asCron());
    expect(res.status).toBe(200);
    expect(sendEmail).toHaveBeenCalledTimes(1);
    const m = sendEmail.mock.calls[0][0];
    expect(m.to).toBe("11@example.com");
    expect(m.subject).toBe("Fall 2026 ended yesterday");
    for (const part of [m.subject, m.text, m.html]) noSeasonText(part);
    expect(tables.season_endings).toHaveLength(1);
    expect(tables.season_endings[0]).toMatchObject({ user_id: U1, ends_on: "2026-12-20", last_error: null });
    expect(tables.season_endings[0].emailed_at).toBeTruthy();

    // A second tick that still lists them (the overlap of two ticks) doesn't send again.
    await POST(asCron());
    expect(sendEmail).toHaveBeenCalledTimes(1);
  });

  it("doesn't send once the recap was seen", async () => {
    tables.season_endings.push({ user_id: U1, season_id: S1, ends_on: "2026-12-20", recap_seen_at: "2026-12-21T10:00:00Z", emailed_at: null, nudged_at: null });
    await POST(asCron());
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("a moved end date is a new send", async () => {
    tables.season_endings.push({ user_id: U1, season_id: S1, ends_on: "2026-12-20", recap_seen_at: null, emailed_at: "2026-12-21T14:00:00Z", nudged_at: null });
    due = [{ ...dueRow(U1), ends_on: "2027-01-05", today: "2027-01-06" }];
    await POST(asCron());
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(tables.season_endings.map((r) => r.ends_on)).toEqual(["2026-12-20", "2027-01-05"]);
  });

  it("the nudge goes out once, stamped apart from the first", async () => {
    tables.season_endings.push({ user_id: U1, season_id: S1, ends_on: "2026-12-20", recap_seen_at: null, emailed_at: "2026-12-21T14:00:00Z", nudged_at: null });
    due = [dueRow(U1, "nudge")];
    await POST(asCron());
    await POST(asCron());
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendEmail.mock.calls[0][0].subject).toBe("Looking back at Fall 2026");
    expect(tables.season_endings[0].nudged_at).toBeTruthy();
  });

  it("gives the claim back when sending fails, so the next tick tries again", async () => {
    sendEmail.mockImplementationOnce(async () => {
      throw new Error("SMTP down");
    });
    const res = await POST(asCron());
    expect(res.status).toBe(500);
    expect(tables.season_endings[0]).toMatchObject({ emailed_at: null, last_error: "SMTP down" });
    await POST(asCron());
    expect(sendEmail).toHaveBeenCalledTimes(2);
    expect(tables.season_endings[0].emailed_at).toBeTruthy();
  });
});

describe("/api/email/season-end from a session", () => {
  it("is the owner's only", async () => {
    expect((await POST(asUser({ seasonId: S1, preview: true }))).status).toBe(401);
    signedIn = U1;
    expect((await POST(asUser({ seasonId: S1, preview: true }))).status).toBe(403);
  });

  it("previews and test-sends for the owner, records nothing, and carries no Season text", async () => {
    signedIn = OWNER;
    const prev = await POST(asUser({ seasonId: S1, preview: true }));
    const out = (await prev.json()) as { subject: string; html: string };
    expect(out.subject).toBe("Fall 2026 ended yesterday");
    noSeasonText(out.subject + out.html);
    expect(sendEmail).not.toHaveBeenCalled();

    const test = await POST(asUser({ seasonId: S1 }));
    expect(test.status).toBe(200);
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendEmail.mock.calls[0][0]).toMatchObject({ to: "22@example.com", subject: "[Test] Fall 2026 ended yesterday" });
    noSeasonText(JSON.stringify(sendEmail.mock.calls[0][0]));
    expect(tables.season_endings).toEqual([]);
  });
});
