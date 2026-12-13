// Per-user feature switches on the server: a route behind a switch refuses a user whose
// switch is off, and a cron only works for users whose switch is on. The fake database
// below answers user_features as the real one would, so the routes' own reads decide.
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;

/** An in-memory table: select/eq/in/is/not/order/limit, update, and single/maybeSingle. */
function table(rows: Row[]) {
  const make = (filters: ((r: Row) => boolean)[], patch?: Row) => {
    const pick = () => rows.filter((r) => filters.every((f) => f(r)));
    const q = {
      select: () => q,
      eq: (c: string, v: unknown) => make([...filters, (r) => r[c] === v], patch),
      in: (c: string, vs: unknown[]) => make([...filters, (r) => vs.includes(r[c])], patch),
      is: (c: string, v: unknown) => make([...filters, (r) => (r[c] ?? null) === v], patch),
      not: (c: string, _op: string, v: unknown) => make([...filters, (r) => (r[c] ?? null) !== v], patch),
      lte: () => q,
      order: () => q,
      limit: () => q,
      update: (p: Row) => make(filters, p),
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

const ON = "11111111-1111-4111-8111-111111111111";
const OFF = "22222222-2222-4222-8222-222222222222";

let tables: Record<string, Row[]>;
const authEmails: Record<string, string> = { [ON]: "on@example.com", [OFF]: "off@example.com" };
const fakeDb = () => ({
  from: (t: string) => table((tables[t] ??= [])),
  auth: {
    admin: {
      getUserById: async (id: string) => ({
        data: { user: authEmails[id] ? { id, email: authEmails[id] } : null },
        error: null,
      }),
    },
  },
});

let signedIn: string | null;
vi.mock("@/lib/agent/server", () => ({
  sessionUser: async () => (signedIn ? { db: fakeDb(), userId: signedIn } : null),
}));
vi.mock("@/utils/supabase/admin", () => ({ createAdminClient: () => fakeDb() }));
vi.mock("@/utils/supabase/userClient", () => ({ userClient: () => fakeDb() }));

const scanInbox = vi.fn(async (userId: string, _cron: boolean) => ({ status: 200, body: { scanned: userId } }));
vi.mock("@/lib/scanInbox", () => ({ scanInbox: (u: string, c: boolean) => scanInbox(u, c) }));

const syncAll = vi.fn(async (..._a: unknown[]) => []);
vi.mock("@/lib/plaid/sync", () => ({ syncAll: (...a: unknown[]) => syncAll(...a) }));
vi.mock("@/lib/plaid/client", () => ({ plaidClient: () => ({}), plaidEnv: () => "sandbox" }));

const getContent = vi.fn(async () => ({ items: [] }));
vi.mock("@/lib/portfolio/client", () => ({
  getContent: () => getContent(),
  portfolioConfigured: () => true,
  PortfolioValidationError: class extends Error {},
}));

const sendEmail = vi.fn(async (..._a: unknown[]) => {});
vi.mock("@/lib/email/send", () => ({ sendEmail: (...a: unknown[]) => sendEmail(...a) }));
vi.mock("@/lib/letterPictures", () => ({
  letterEmailPictures: async () => ({ cids: new Map(), inline: [] }),
  sweepDeletedLetterPictures: async () => [],
}));
vi.mock("@/lib/email/letter", () => ({ renderLetter: () => ({ subject: "s", text: "t", html: "h" }) }));

const { POST: inboxScan } = await import("@/app/api/inbox/scan/route");
const { POST: plaidSync } = await import("@/app/api/plaid/sync/route");
const { GET: portfolioGet } = await import("@/app/api/portfolio/route");
const { POST: weekly } = await import("@/app/api/email/weekly/route");
const { POST: deliver } = await import("@/app/api/letters/deliver/route");

const switches = (feature: string) => [
  { user_id: ON, feature, enabled: true },
  { user_id: OFF, feature, enabled: false },
];
const asUser = (url: string) => new Request(url, { method: "POST", body: "{}" });
const asCron = (url: string) => new Request(url, { method: "POST", body: "{}", headers: { authorization: "Bearer cron-secret" } });

beforeEach(() => {
  process.env.WATCH_CRON_SECRET = "cron-secret";
  tables = {};
  signedIn = null;
  vi.clearAllMocks();
});

describe("a switch that's off refuses on the server", () => {
  it("Gmail scan", async () => {
    tables.user_features = switches("google");
    signedIn = OFF;
    const res = await inboxScan(asUser("http://x/api/inbox/scan"));
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ off: "google" });
    expect(scanInbox).not.toHaveBeenCalled();

    signedIn = ON;
    expect((await inboxScan(asUser("http://x/api/inbox/scan"))).status).toBe(200);
    expect(scanInbox).toHaveBeenCalledWith(ON, false);
  });

  it("Plaid sync", async () => {
    tables.user_features = switches("plaid");
    signedIn = OFF;
    const res = await plaidSync(asUser("http://x/api/plaid/sync"));
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ off: "plaid" });
    expect(syncAll).not.toHaveBeenCalled();

    signedIn = ON;
    expect((await plaidSync(asUser("http://x/api/plaid/sync"))).status).toBe(200);
    expect(syncAll.mock.calls[0][3]).toEqual([ON]);
  });

  it("Portfolio", async () => {
    tables.user_features = switches("portfolio");
    signedIn = OFF;
    const req = () => new Request("http://x/api/portfolio?file=projects") as unknown as Parameters<typeof portfolioGet>[0];
    const off = await portfolioGet(Object.assign(req(), { nextUrl: new URL("http://x/api/portfolio?file=projects") }));
    expect(off.status).toBe(403);
    expect(getContent).not.toHaveBeenCalled();

    signedIn = ON;
    const on = await portfolioGet(Object.assign(req(), { nextUrl: new URL("http://x/api/portfolio?file=projects") }));
    expect(on.status).toBe(200);
  });

  it("a user with no switch row at all is off", async () => {
    signedIn = ON;
    expect((await inboxScan(asUser("http://x/api/inbox/scan"))).status).toBe(403);
  });

  it("signed out is 401", async () => {
    expect((await plaidSync(asUser("http://x/api/plaid/sync"))).status).toBe(401);
  });
});

describe("crons skip users whose switch is off", () => {
  it("the inbox scan runs only for users with Google on", async () => {
    tables.user_features = switches("google");
    const res = await inboxScan(asCron("http://x/api/inbox/scan"));
    expect(res.status).toBe(200);
    expect(scanInbox.mock.calls.map((c) => c[0])).toEqual([ON]);
  });

  it("the Plaid sync syncs only users with Plaid on", async () => {
    tables.user_features = switches("plaid");
    expect((await plaidSync(asCron("http://x/api/plaid/sync"))).status).toBe(200);
    expect(syncAll.mock.calls[0][3]).toEqual([ON]);
  });

  it("the weekly email runs for enabled users even with Google off", async () => {
    tables.user_features = switches("google");
    tables.weekly_email = [{ id: 1, user_id: ON, enabled: true }, { id: 1, user_id: OFF, enabled: true }];
    tables.settings = [{ id: 1, timezone: "UTC" }];
    const res = await weekly(asCron("http://x/api/email/weekly"));
    expect(((await res.json()) as { users: { userId: string }[] }).users.map((u) => u.userId)).toEqual([ON, OFF]);
  });

  it("letters are emailed for active writers even with Google off", async () => {
    tables.user_features = switches("google");
    tables.future_letters = [
      { id: "a", user_id: ON, body: "", written_at: "", opened_at: "2026-01-01", emailed_at: null },
      { id: "b", user_id: OFF, body: "", written_at: "", opened_at: "2026-01-01", emailed_at: null },
    ];
    tables.settings = [{ user_id: ON, timezone: "UTC" }, { user_id: OFF, timezone: "UTC" }];
    const res = await deliver(asCron("http://x/api/letters/deliver"));
    expect(await res.json()).toMatchObject({ sent: 2, failed: 0 });
    expect(sendEmail.mock.calls.map((c) => (c[0] as { to: string }).to)).toEqual(["on@example.com", "off@example.com"]);
    expect(tables.future_letters.every((l) => l.emailed_at != null)).toBe(true);
  });
});

describe("crons skip disabled accounts (Settings > Users)", () => {
  const bothOn = (feature: string) => [
    { user_id: ON, feature, enabled: true },
    { user_id: OFF, feature, enabled: true },
  ];

  it("the inbox scan and the Plaid sync skip a disabled user with the switch on", async () => {
    tables.user_features = [...bothOn("google"), ...bothOn("plaid")];
    tables.account_access = [{ user_id: OFF, disabled_at: "2026-12-11T00:00:00Z", tokens_revoked_at: "2026-12-11T00:00:00Z" }];
    expect((await inboxScan(asCron("http://x/api/inbox/scan"))).status).toBe(200);
    expect(scanInbox.mock.calls.map((c) => c[0])).toEqual([ON]);
    expect((await plaidSync(asCron("http://x/api/plaid/sync"))).status).toBe(200);
    expect(syncAll.mock.calls[0][3]).toEqual([ON]);
  });

  it("weekly email and future letters skip disabled accounts too", async () => {
    tables.weekly_email = [{ id: 1, user_id: ON, enabled: true }, { id: 1, user_id: OFF, enabled: true }];
    tables.future_letters = [
      { id: "a", user_id: ON, body: "", written_at: "", opened_at: "2026-01-01", emailed_at: null },
      { id: "b", user_id: OFF, body: "", written_at: "", opened_at: "2026-01-01", emailed_at: null },
    ];
    tables.settings = [{ id: 1, user_id: ON, timezone: "UTC" }, { id: 1, user_id: OFF, timezone: "UTC" }];
    tables.account_access = [{ user_id: OFF, disabled_at: "2026-12-11T00:00:00Z", tokens_revoked_at: null }];
    const wRes = await weekly(asCron("http://x/api/email/weekly"));
    expect(((await wRes.json()) as { users: { userId: string }[] }).users.map((u) => u.userId)).toEqual([ON]);
    const dRes = await deliver(asCron("http://x/api/letters/deliver"));
    expect(await dRes.json()).toMatchObject({ sent: 1, failed: 0 });
    expect(sendEmail.mock.calls.map((c) => (c[0] as { to: string }).to)).toEqual(["on@example.com"]);
    expect(tables.future_letters.find((l) => l.id === "b")?.emailed_at).toBeNull();
  });

  it("revoked tokens alone don't stop a cron", async () => {
    tables.user_features = bothOn("google");
    tables.account_access = [{ user_id: OFF, disabled_at: null, tokens_revoked_at: "2026-12-11T00:00:00Z" }];
    await inboxScan(asCron("http://x/api/inbox/scan"));
    expect(scanInbox.mock.calls.map((c) => c[0])).toEqual([ON, OFF]);
  });
});
