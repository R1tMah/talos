// Eligibility, Supabase Auth email lookup, schedule/cap preservation, and error handling for
// /api/email/weekly and /api/letters/deliver (both decoupled from Google OAuth).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;

function table(rows: Row[]) {
  const make = (filters: ((r: Row) => boolean)[], patch?: Row, cap?: number) => {
    const pick = () => {
      const out = rows.filter((r) => filters.every((f) => f(r)));
      return cap != null ? out.slice(0, cap) : out;
    };
    const q = {
      select: () => q,
      eq: (c: string, v: unknown) => make([...filters, (r) => r[c] === v], patch, cap),
      in: (c: string, vs: unknown[]) => make([...filters, (r) => vs.includes(r[c])], patch, cap),
      is: (c: string, v: unknown) => make([...filters, (r) => (r[c] ?? null) === v], patch, cap),
      not: (c: string, _op: string, v: unknown) => make([...filters, (r) => (r[c] ?? null) !== v], patch, cap),
      lte: () => q,
      gte: () => q,
      order: () => q,
      limit: (n: number) => make(filters, patch, n),
      update: (p: Row) => make(filters, p, cap),
      maybeSingle: async () => ({ data: pick()[0] ?? null, error: null }),
      single: async () => (pick()[0] ? { data: pick()[0], error: null } : { data: null, error: { message: "none" } }),
      then: (ok: (v: unknown) => unknown, no?: (e: unknown) => unknown) => {
        if (patch) for (const r of pick()) Object.assign(r, patch);
        return Promise.resolve({ data: pick(), error: null }).then(ok, no);
      },
    };
    return q;
  };
  return make([]);
}

const U1 = "11111111-1111-4111-8111-111111111111";
const U2 = "22222222-2222-4222-8222-222222222222";
const U_DISABLED = "33333333-3333-4333-8333-333333333333";
const U_OFF = "44444444-4444-4444-8444-444444444444";

let tables: Record<string, Row[]>;
let authUsers: Record<string, { id: string; email?: string }>;
let signedIn: string | null;

const getUserById = vi.fn(async (id: string) => ({
  data: { user: authUsers[id] ?? null },
  error: authUsers[id] ? null : { message: "not found" },
}));

const dbFor = (userId: string | null) => ({
  from: (t: string) => {
    const all = (tables[t] ??= []);
    const scoped = userId ? all.filter((r) => r.user_id === userId) : all;
    return table(scoped);
  },
  auth: { admin: { getUserById } },
});

vi.mock("@/utils/supabase/admin", () => ({ createAdminClient: () => dbFor(null) }));
vi.mock("@/utils/supabase/userClient", () => ({ userClient: (userId: string) => dbFor(userId) }));
vi.mock("@/lib/agent/server", () => ({
  sessionUser: async () => (signedIn ? { db: dbFor(signedIn), userId: signedIn } : null),
}));

const sendEmail = vi.fn(async (..._a: unknown[]) => {});
vi.mock("@/lib/email/send", () => ({ sendEmail: (...a: unknown[]) => sendEmail(...a) }));

const logCaught = vi.fn(async (..._a: unknown[]) => {});
vi.mock("@/lib/errors/logCaught", () => ({ logCaught: (...a: unknown[]) => logCaught(...a) }));

const sweepDeletedLetterPictures = vi.fn(async () => ["orphan-1"]);
const letterEmailPictures = vi.fn(async () => ({
  cids: new Map([["pic/1.jpg", "picture-1@talos"]]),
  inline: [{ cid: "picture-1@talos", contentType: "image/jpeg", filename: "picture-1.jpg", data: new Uint8Array([9]) }],
}));
vi.mock("@/lib/letterPictures", () => ({
  letterEmailPictures: () => letterEmailPictures(),
  sweepDeletedLetterPictures: () => sweepDeletedLetterPictures(),
}));

const { POST: weekly } = await import("@/app/api/email/weekly/route");
const { POST: deliver } = await import("@/app/api/letters/deliver/route");

const asCron = (url: string) => new Request(url, { method: "POST", body: "{}", headers: { authorization: "Bearer cron-secret" } });
const asUser = (url: string, body: unknown = {}) => new Request(url, { method: "POST", body: JSON.stringify(body) });

beforeEach(() => {
  vi.useFakeTimers();
  // Sunday 2026-10-25 17:00 UTC = 1:00 PM EDT (due for Sunday 1 PM in America/New_York).
  vi.setSystemTime(new Date("2026-10-25T17:00:00Z"));
  process.env.WATCH_CRON_SECRET = "cron-secret";
  signedIn = null;
  authUsers = {
    [U1]: { id: U1, email: "u1@example.com" },
    [U2]: { id: U2, email: "u2@example.com" },
    [U_DISABLED]: { id: U_DISABLED, email: "disabled@example.com" },
    [U_OFF]: { id: U_OFF, email: "off@example.com" },
  };
  tables = {
    // Notice: google is OFF for everyone and google_auth is completely empty.
    user_features: [
      { user_id: U1, feature: "google", enabled: false },
      { user_id: U2, feature: "google", enabled: false },
    ],
    google_auth: [],
    account_access: [{ user_id: U_DISABLED, disabled_at: "2026-10-01T00:00:00Z" }],
  };
  vi.clearAllMocks();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("/api/email/weekly", () => {
  const cfgRow = (user_id: string, over: Row = {}): Row => ({
    id: 1, user_id, enabled: true, sections: ["reminders"], send_day: 0, send_hour: 13,
    hide_empty: false, last_sent_on: null, last_error: "old err", ...over,
  });

  it("cron sends to every active enabled user with Google off, resolves Auth email, and skips disabled/off/already-sent users", async () => {
    tables.weekly_email = [
      cfgRow(U1),
      cfgRow(U2, { last_sent_on: "2026-10-25" }), // already sent today
      cfgRow(U_DISABLED), // disabled account
      cfgRow(U_OFF, { enabled: false }), // weekly email switched off
    ];
    tables.settings = [
      { id: 1, user_id: U1, timezone: "America/New_York", archived_tabs: [] },
      { id: 1, user_id: U2, timezone: "America/New_York", archived_tabs: [] },
      { id: 1, user_id: U_DISABLED, timezone: "America/New_York", archived_tabs: [] },
      { id: 1, user_id: U_OFF, timezone: "America/New_York", archived_tabs: [] },
    ];
    tables.open_reminders = [{ user_id: U1, body: "ship smtp", due_date: null }];

    const res = await weekly(asCron("https://talos.app/api/email/weekly"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.users).toEqual([
      { userId: U1, status: 200, sent: true },
      { userId: U2, status: 200, sent: false, why: "not due" },
    ]);
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendEmail.mock.calls[0][0]).toMatchObject({ to: "u1@example.com" });
    expect((sendEmail.mock.calls[0][0] as { text: string }).text).toContain("ship smtp");
    expect(tables.weekly_email.find((r) => r.user_id === U1)).toMatchObject({ last_sent_on: "2026-10-25", last_error: null });
    // U2 was not due, so auth.admin.getUserById wasn't even called for U2.
    expect(getUserById).toHaveBeenCalledTimes(1);
  });

  it("cron records last_error, leaves last_sent_on unset, and logs via logCaught when sendEmail fails", async () => {
    tables.weekly_email = [cfgRow(U1)];
    tables.settings = [{ id: 1, user_id: U1, timezone: "America/New_York", archived_tabs: [] }];
    tables.open_reminders = [];
    sendEmail.mockRejectedValueOnce(new Error("SMTP_USER or SMTP_PASS is not set"));

    const res = await weekly(asCron("https://talos.app/api/email/weekly"));
    expect(res.status).toBe(500);
    expect(tables.weekly_email[0]).toMatchObject({ last_sent_on: null, last_error: "SMTP_USER or SMTP_PASS is not set" });
    expect(logCaught).toHaveBeenCalledWith(expect.any(Request), null, expect.objectContaining({ source: "cron", userId: U1 }));
  });

  it("test send and preview work for a signed-in user with Google off, and signed-out gets 401", async () => {
    expect((await weekly(asUser("https://talos.app/api/email/weekly"))).status).toBe(401);

    signedIn = U1;
    tables.weekly_email = [cfgRow(U1, { enabled: false })];
    tables.settings = [{ id: 1, user_id: U1, timezone: "America/New_York", archived_tabs: [] }];
    tables.open_reminders = [{ user_id: U1, body: "check preview", due_date: null }];

    const prev = await weekly(asUser("https://talos.app/api/email/weekly", { preview: true }));
    expect(prev.status).toBe(200);
    expect(await prev.json()).toMatchObject({ subject: expect.stringContaining("TALOS week"), html: expect.stringContaining("check preview") });
    expect(sendEmail).not.toHaveBeenCalled();

    const test = await weekly(asUser("https://talos.app/api/email/weekly", {}));
    expect(test.status).toBe(200);
    expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({
      to: "u1@example.com",
      subject: expect.stringMatching(/^\[Test\] /),
    }));
    expect(tables.weekly_email[0].last_sent_on).toBeNull();
  });
});

describe("/api/letters/deliver", () => {
  it("opens and delivers letters with Google off, skips disabled users without wasting cap, enforces 10-per-tick cap, and runs picture cleanup", async () => {
    const disabledLetters = Array.from({ length: 12 }, (_, i) => ({
      id: `dis-${i}`, user_id: U_DISABLED, body: "locked out", written_at: "2026-01-01T12:00:00Z",
      deliver_at: "2026-10-25T16:00:00Z", opened_at: "2026-10-25T16:00:00Z", emailed_at: null,
    }));
    const activeLetters = Array.from({ length: 12 }, (_, i) => ({
      id: `act-${i}`, user_id: i % 2 === 0 ? U1 : U2, body: `letter ${i}\n[[picture:pic/1.jpg]]`, written_at: "2026-01-01T12:00:00Z",
      deliver_at: "2026-10-25T16:00:00Z", opened_at: i === 0 ? null : "2026-10-25T16:00:00Z", emailed_at: null,
    }));
    tables.future_letters = [...disabledLetters, ...activeLetters];
    tables.settings = [
      { user_id: U1, timezone: "America/New_York" },
      { user_id: U2, timezone: "America/New_York" },
      { user_id: U_DISABLED, timezone: "America/New_York" },
    ];

    const res = await deliver(asCron("https://talos.app/api/letters/deliver"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ sent: 10, failed: 0, pictureCleanup: 1 });

    // 10 active letters sent, 2 remain queued for the next tick, 0 disabled letters sent.
    expect(sendEmail).toHaveBeenCalledTimes(10);
    expect(tables.future_letters.filter((l) => l.user_id === U_DISABLED && l.emailed_at != null)).toHaveLength(0);
    expect(tables.future_letters.filter((l) => l.user_id !== U_DISABLED && l.emailed_at != null)).toHaveLength(10);
    // Inline pictures forwarded and getUserById cached per writer (only U1 and U2 looked up).
    expect(sendEmail.mock.calls[0][0]).toMatchObject({
      inline: [{ cid: "picture-1@talos" }],
    });
    expect(getUserById).toHaveBeenCalledTimes(2);
    expect(sweepDeletedLetterPictures).toHaveBeenCalledTimes(1);
  });

  it("records email_error and logs failure without marking emailed_at", async () => {
    tables.future_letters = [
      { id: "l1", user_id: U1, body: "hi", written_at: "2026-01-01T12:00:00Z", deliver_at: "2026-10-25T16:00:00Z", opened_at: "2026-10-25T16:00:00Z", emailed_at: null },
    ];
    tables.settings = [{ user_id: U1, timezone: "America/New_York" }];
    sendEmail.mockRejectedValueOnce(new Error("SMTP auth failed"));

    const res = await deliver(asCron("https://talos.app/api/letters/deliver"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ sent: 0, failed: 1, pictureCleanup: 1 });
    expect(tables.future_letters[0]).toMatchObject({ emailed_at: null, email_error: "SMTP auth failed" });
    expect(logCaught).toHaveBeenCalledWith(expect.any(Request), expect.any(Error), expect.objectContaining({ source: "cron", userId: U1 }));
  });
});
