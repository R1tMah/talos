// /api/push/tick with the service-role client, web-push and chess.com faked: the cron
// secret is required, overdue reminders go out grouped and repeat on their interval, a
// 404/410 soft-deletes that device while the others still get theirs, quiet hours hold
// everything back, the digest goes once, chess starts from a baseline, and the nudge goes
// only on a day with nothing logged.

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChessGame } from "@/lib/chess";

type Row = Record<string, unknown>;

const state = vi.hoisted(() => ({
  db: {} as Record<string, Row[]>,
  games: [] as unknown[],
  chessFor: [] as string[], // whose chess.com games were fetched
  sent: [] as { endpoint: string; payload: Record<string, string> }[],
  fail: new Map<string, number>(), // endpoint -> status code the push service answers
}));
const failing = new Set<string>(); // tables whose reads fail

vi.mock("web-push", () => ({
  default: {
    sendNotification: async (sub: { endpoint: string }, body: string) => {
      const status = state.fail.get(sub.endpoint);
      if (status) throw Object.assign(new Error(`push service ${status}`), { statusCode: status });
      state.sent.push({ endpoint: sub.endpoint, payload: JSON.parse(body) });
      return { statusCode: 201 };
    },
  },
}));

vi.mock("@/lib/push/recentChessGames", () => ({ recentChessGames: async (username: string) => (state.chessFor.push(username), state.games) }));

const OWNER = "440421a2-aa8b-4990-875e-f1433dd8be01";
const SECOND = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";

/**
 * The query shapes runTick uses, over in-memory rows. `as` is a user client (RLS: only their
 * rows); `onBehalf` is the service role for a user (every row, inserts default to them).
 */
function from(name: string, { as, onBehalf }: { as?: string; onBehalf?: string } = {}) {
  const rows = (state.db[name] ??= []);
  const filters: ((r: Row) => boolean)[] = as ? [(r) => r.user_id === as] : [];
  let patch: Row | null = null;
  const matching = () => rows.filter((r) => filters.every((f) => f(r)));
  const run = () => {
    if (patch) matching().forEach((r) => Object.assign(r, patch));
    if (failing.has(name)) return { data: null, count: null, error: { message: `${name} failed` } };
    return { data: patch ? null : matching().map((r) => ({ ...r })), count: matching().length, error: null };
  };
  const q = {
    select: () => q,
    eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), q),
    is: (c: string, v: unknown) => (filters.push((r) => (r[c] ?? null) === v), q),
    not: (c: string, op: string, v: unknown) => (filters.push((r) => op === "is" && (r[c] ?? null) !== v), q),
    lt: (c: string, v: string) => (filters.push((r) => r[c] != null && String(r[c]) < v), q),
    gte: (c: string, v: string) => (filters.push((r) => r[c] != null && String(r[c]) >= v), q),
    in: (c: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[c])), q),
    update: (p: Row) => ((patch = p), q),
    insert: async (add: Row[]) => (rows.push(...add.map((r) => ({ user_id: as ?? onBehalf, ...r }))), { error: null }),
    maybeSingle: async () => ({ data: matching()[0] ? { ...matching()[0] } : null, error: null }),
    single: async () => {
      const r = matching()[0];
      return r ? { data: { ...r }, error: null } : { data: null, error: { message: "no rows" } };
    },
    then: (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) => Promise.resolve(run()).then(ok, bad),
  };
  return q;
}

vi.mock("@/utils/supabase/admin", () => ({ createAdminClient: () => ({ from: (n: string) => from(n) }) }));
vi.mock("@/utils/supabase/userClient", () => ({ userClient: (id: string) => ({ from: (n: string) => from(n, { as: id }) }) }));
vi.mock("@/utils/supabase/serviceClientFor", () => ({ serviceClientFor: (id: string) => ({ from: (n: string) => from(n, { onBehalf: id }) }) }));

import { POST } from "@/app/api/push/tick/route";

const SECRET = "cron-secret";
const tick = (auth: string | null = `Bearer ${SECRET}`) =>
  POST(new Request("http://x/api/push/tick", { method: "POST", headers: auth ? { authorization: auth } : {} }));
/** Boston is UTC-5 in December: 15:00Z is 10 AM there. */
const at = (iso: string) => vi.setSystemTime(new Date(iso));
const logged = (kind: string) => state.db.push_log.filter((l) => l.kind === kind);

const game = (end: number, opp = "rival"): ChessGame => ({
  url: `https://www.chess.com/game/live/${end}`, end, cls: "blitz", rated: true, color: "white", outcome: "win", rating: 1200, opp, oppRating: 1190,
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  process.env.WATCH_CRON_SECRET = SECRET;
  process.env.SUPABASE_SECRET_KEY = "service";
  process.env.VAPID_PUBLIC_KEY = "pub";
  process.env.VAPID_PRIVATE_KEY = "priv";
  process.env.VAPID_SUBJECT = "mailto:owner@example.com";
  state.sent = [];
  state.fail = new Map();
  state.games = [];
  state.chessFor = [];
  failing.clear();
  state.db = {
    settings: [{ id: 1, timezone: "America/New_York", chess_username: "ChessM12326" }],
    push_settings: [{
      id: 1, overdue_on: true, digest_on: false, chess_on: false, repeat_hours: 4,
      quiet_start: "22:00", quiet_end: "08:00", digest_at: "18:00", chess_since: null,
    }],
    push_subscriptions: [
      { id: "s1", endpoint: "https://push.example/phone", p256dh: "k1", auth: "a1", deleted_at: null, last_ok_at: null },
      { id: "s2", endpoint: "https://push.example/laptop", p256dh: "k2", auth: "a2", deleted_at: null, last_ok_at: null },
    ],
    push_log: [],
    reminders: [
      { id: "r1", body: "Renew passport", due_date: "2026-12-08", done_at: null, deleted_at: null },
      { id: "r2", body: "Email Stripe", due_date: "2026-12-09", done_at: null, deleted_at: null },
      { id: "r3", body: "Due today", due_date: "2026-12-10", done_at: null, deleted_at: null },
      { id: "r4", body: "Done already", due_date: "2026-12-01", done_at: "2026-12-02T00:00:00Z", deleted_at: null },
      { id: "r5", body: "Dismissed", due_date: "2026-12-01", done_at: null, deleted_at: "2026-12-02T00:00:00Z" },
      { id: "r6", body: "No date", due_date: null, done_at: null, deleted_at: null },
    ],
    applications: [{ id: "app1", reminder_id: "r2", deleted_at: null }],
    application_reminders: [],
    open_application_reminders: [],
  };
  for (const rows of Object.values(state.db)) for (const r of rows) r.user_id ??= OWNER;
});

describe("auth", () => {
  it("refuses a request without the cron secret, or with the wrong one, and sends nothing", async () => {
    at("2026-12-10T15:00:00Z");
    expect((await tick(null)).status).toBe(401);
    expect((await tick("Bearer nope")).status).toBe(401);
    expect(state.sent).toEqual([]);
    expect(state.db.push_log).toEqual([]);
  });
});

describe("overdue", () => {
  it("sends one notification for every overdue item, to every device, and logs each item", async () => {
    at("2026-12-10T15:00:00Z");
    const res = await tick();
    expect(res.status).toBe(200);
    expect(state.sent.map((s) => s.endpoint).sort()).toEqual(["https://push.example/laptop", "https://push.example/phone"]);
    expect(state.sent[0].payload).toEqual({ title: "2 overdue", body: "Renew passport, Email Stripe", tag: "overdue", url: "/tabs" });
    expect(logged("overdue").map((l) => l.item_key).sort()).toEqual(["r1", "r2"]);
    expect(state.db.push_subscriptions.every((s) => s.last_ok_at)).toBe(true);
  });

  it("a single overdue application reminder opens that application", async () => {
    state.db.reminders = state.db.reminders.filter((r) => r.id !== "r1");
    at("2026-12-10T15:00:00Z");
    await tick();
    expect(state.sent[0].payload).toEqual({ title: "Overdue", body: "Email Stripe (due Dec 9)", tag: "overdue", url: "/tabs/applications/app1" });
  });

  it("repeats only once the interval has passed", async () => {
    at("2026-12-10T15:00:00Z");
    await tick();
    state.sent = [];
    at("2026-12-10T17:00:00Z");
    await tick();
    expect(state.sent).toEqual([]);
    at("2026-12-10T19:00:00Z");
    await tick();
    expect(state.sent).toHaveLength(2);
    expect(logged("overdue")).toHaveLength(4);
  });

  it("before 4 AM, yesterday's due date isn't overdue yet", async () => {
    state.db.reminders = [{ id: "r9", user_id: OWNER, body: "Late night", due_date: "2026-12-09", done_at: null, deleted_at: null }];
    state.db.push_settings[0].quiet_start = state.db.push_settings[0].quiet_end = "00:00";
    at("2026-12-10T08:00:00Z"); // 3 AM in Boston: still Dec 9 in the app
    await tick();
    expect(state.sent).toEqual([]);
    at("2026-12-10T09:05:00Z"); // 4:05 AM
    await tick();
    expect(state.sent).toHaveLength(2);
  });
});

describe("push service answers", () => {
  it("a 410 soft-deletes that device; the other still gets it, and the send is logged", async () => {
    state.fail.set("https://push.example/laptop", 410);
    at("2026-12-10T15:00:00Z");
    expect((await tick()).status).toBe(200);
    expect(state.sent.map((s) => s.endpoint)).toEqual(["https://push.example/phone"]);
    const [phone, laptop] = state.db.push_subscriptions;
    expect(phone.deleted_at).toBeNull();
    expect(phone.last_ok_at).toBeTruthy();
    expect(laptop.deleted_at).toBeTruthy();
    expect(logged("overdue")).toHaveLength(2);
  });

  it("a 404 does the same", async () => {
    state.fail.set("https://push.example/phone", 404);
    at("2026-12-10T15:00:00Z");
    await tick();
    expect(state.db.push_subscriptions[0].deleted_at).toBeTruthy();
    expect(state.db.push_subscriptions[1].deleted_at).toBeNull();
  });

  it("any other failure keeps the device and doesn't stop the others", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    state.fail.set("https://push.example/laptop", 500);
    at("2026-12-10T15:00:00Z");
    await tick();
    expect(state.sent.map((s) => s.endpoint)).toEqual(["https://push.example/phone"]);
    expect(state.db.push_subscriptions.every((s) => s.deleted_at == null)).toBe(true);
  });

  it("when every device fails, nothing is logged, so the next tick tries again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    state.fail.set("https://push.example/laptop", 500).set("https://push.example/phone", 503);
    at("2026-12-10T15:00:00Z");
    await tick();
    expect(state.db.push_log).toEqual([]);
  });
});

describe("quiet hours", () => {
  it("sends nothing and marks nothing; what was due goes out when they end", async () => {
    state.db.push_settings[0].chess_on = true;
    state.db.push_settings[0].digest_on = true;
    state.games = [game(1_765_300_000)];
    at("2026-12-11T04:00:00Z"); // 11 PM in Boston
    const res = await tick();
    expect(await res.json()).toMatchObject({ users: [{ userId: OWNER, why: "quiet" }] });
    expect(state.sent).toEqual([]);
    expect(state.db.push_log).toEqual([]);
    expect(state.db.push_settings[0].chess_since).toBeNull();
    at("2026-12-11T13:00:00Z"); // 8 AM
    await tick();
    expect(state.sent.length).toBeGreaterThan(0);
  });
});

describe("digest", () => {
  beforeEach(() => {
    state.db.push_settings[0].overdue_on = false;
    state.db.push_settings[0].digest_on = true;
    state.db.open_application_reminders = [{ user_id: OWNER, company: "Stripe", position: "SWE Intern" }, { user_id: OWNER, company: "Figma", position: "PM" }];
  });

  it("goes out once at the digest time in the owner's timezone", async () => {
    at("2026-12-10T22:55:00Z"); // 5:55 PM
    await tick();
    expect(state.sent).toEqual([]);
    at("2026-12-10T23:00:00Z"); // 6 PM
    await tick();
    expect(state.sent[0].payload).toEqual({
      title: "2 jobs to apply to", body: "Stripe · SWE Intern\nFigma · PM", tag: "digest", url: "/tabs/recruiting?tab=applications",
    });
    expect(logged("digest").map((l) => l.item_key)).toEqual(["2026-12-10"]);
    state.sent = [];
    at("2026-12-10T23:05:00Z");
    await tick();
    expect(state.sent).toEqual([]);
  });

  it("sends nothing when there's nothing to apply to", async () => {
    state.db.open_application_reminders = [];
    at("2026-12-10T23:00:00Z");
    await tick();
    expect(state.sent).toEqual([]);
  });
});

describe("chess", () => {
  beforeEach(() => {
    state.db.push_settings[0].overdue_on = false;
    state.db.push_settings[0].chess_on = true;
  });

  it("the first run only records the newest game; each newer game is then announced once", async () => {
    state.games = [game(1_765_000_000), game(1_765_100_000)];
    at("2026-12-10T15:00:00Z");
    await tick();
    expect(state.sent).toEqual([]);
    expect(state.db.push_settings[0].chess_since).toBe(1_765_100_000);

    state.games.push(game(1_765_200_000, "hikaru"));
    at("2026-12-10T15:05:00Z");
    await tick();
    expect(state.sent.map((s) => s.payload.title)).toEqual(["Game vs hikaru ended (Win, Blitz)", "Game vs hikaru ended (Win, Blitz)"]);
    expect(state.db.push_settings[0].chess_since).toBe(1_765_200_000);

    state.sent = [];
    at("2026-12-10T15:10:00Z");
    await tick();
    expect(state.sent).toEqual([]);
    expect(logged("chess")).toHaveLength(1);
  });

  it("a game already in the log isn't announced again, even if the mark didn't move", async () => {
    const g = game(1_765_200_000);
    state.db.push_settings[0].chess_since = 1_765_100_000;
    state.db.push_log = [{ user_id: OWNER, kind: "chess", item_key: g.url, sent_at: "2026-12-10T14:55:00Z" }];
    state.games = [g];
    at("2026-12-10T15:00:00Z");
    await tick();
    expect(state.sent).toEqual([]);
    expect(state.db.push_settings[0].chess_since).toBe(1_765_200_000);
  });

  it("switched off, the mark is cleared, so switching on starts from a new baseline", async () => {
    state.db.push_settings[0].chess_since = 1_765_000_000;
    state.db.push_settings[0].chess_on = false;
    state.games = [game(1_765_100_000)];
    at("2026-12-10T15:00:00Z");
    await tick();
    expect(state.db.push_settings[0].chess_since).toBeNull();
    expect(state.sent).toEqual([]);
  });
});

describe("nudge", () => {
  // The owner nudged at 9 PM Boston (02:00Z the next day), with nothing overdue to muddle the sends.
  const nudgeAt = (hour: number | null) => {
    state.db.reminders = [];
    state.db.onboarding = [{ user_id: OWNER, nudge_hour: hour }];
    state.db.push_settings[0].quiet_start = state.db.push_settings[0].quiet_end = "00:00";
  };
  const nudges = () => state.sent.filter((s) => s.payload.tag === "nudge");

  it("goes out once at the chosen hour on a day with nothing logged", async () => {
    nudgeAt(21);
    at("2026-12-11T01:55:00Z");
    await tick();
    expect(nudges()).toEqual([]);
    at("2026-12-11T02:00:00Z");
    expect((await tick()).status).toBe(200);
    expect(nudges().map((s) => s.endpoint).sort()).toEqual(["https://push.example/laptop", "https://push.example/phone"]);
    expect(logged("nudge").map((l) => l.item_key)).toEqual(["2026-12-10"]);
    at("2026-12-11T02:05:00Z");
    await tick();
    expect(nudges()).toHaveLength(2);
  });

  it("isn't sent when something was logged since 4 AM, and the day is marked done", async () => {
    nudgeAt(21);
    state.db.food_log = [{ user_id: OWNER, created_at: "2026-12-10T09:30:00.000Z", deleted_at: null }]; // 4:30 AM Boston
    at("2026-12-11T02:00:00Z");
    await tick();
    expect(nudges()).toEqual([]);
    expect(logged("nudge").map((l) => l.item_key)).toEqual(["2026-12-10"]);
  });

  it("an entry from before 4 AM is yesterday's, so it still goes out", async () => {
    nudgeAt(21);
    state.db.weights = [{ user_id: OWNER, created_at: "2026-12-10T08:30:00.000Z", deleted_at: null }]; // 3:30 AM Boston
    at("2026-12-11T02:00:00Z");
    await tick();
    expect(nudges()).toHaveLength(2);
  });

  it("another user's entry doesn't count", async () => {
    nudgeAt(21);
    state.db.notes = [{ user_id: SECOND, created_at: "2026-12-10T20:00:00.000Z", deleted_at: null }];
    at("2026-12-11T02:00:00Z");
    await tick();
    expect(nudges()).toHaveLength(2);
  });

  it("no hour, or no onboarding row, means no nudge", async () => {
    nudgeAt(null);
    at("2026-12-11T02:00:00Z");
    expect((await tick()).status).toBe(200);
    delete state.db.onboarding;
    expect((await tick()).status).toBe(200);
    expect(nudges()).toEqual([]);
  });

  it("a failed entry read sends nothing and marks nothing, and is reported", async () => {
    nudgeAt(21);
    failing.add("runs");
    at("2026-12-11T02:00:00Z");
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await tick();
    quiet.mockRestore();
    expect(await res.json()).toMatchObject({ users: [{ userId: OWNER, errors: ["nudge: couldn't read today's entries"] }] });
    expect(nudges()).toEqual([]);
    expect(logged("nudge")).toEqual([]);
  });

  it("an hour inside quiet hours waits for them to end", async () => {
    nudgeAt(23);
    state.db.push_settings[0].quiet_start = "22:00";
    state.db.push_settings[0].quiet_end = "08:00";
    at("2026-12-11T04:00:00Z"); // 11 PM Boston
    await tick();
    expect(nudges()).toEqual([]);
    at("2026-12-11T13:00:00Z"); // 8 AM Boston
    await tick();
    expect(nudges()).toHaveLength(2);
  });
});

describe("no devices", () => {
  it("sends nothing and logs nothing", async () => {
    state.db.push_subscriptions.forEach((s) => (s.deleted_at = "2026-12-01T00:00:00Z"));
    at("2026-12-10T15:00:00Z");
    expect(await (await tick()).json()).toMatchObject({ users: [{ userId: OWNER, why: "no devices" }] });
    expect(state.db.push_log).toEqual([]);
  });
});

describe("more than one user", () => {
  const second = () => {
    state.db.settings.push({ id: 1, user_id: SECOND, timezone: "America/Los_Angeles" });
    state.db.push_settings.push({
      id: 1, user_id: SECOND, overdue_on: true, digest_on: false, chess_on: true, repeat_hours: 4,
      quiet_start: "23:00", quiet_end: "06:00", digest_at: "18:00", chess_since: null,
    });
    state.db.push_subscriptions.push({ id: "s3", user_id: SECOND, endpoint: "https://push.example/theirs", p256dh: "k3", auth: "a3", deleted_at: null, last_ok_at: null });
    state.db.reminders.push({ id: "q1", user_id: SECOND, body: "Their errand", due_date: "2026-12-01", done_at: null, deleted_at: null });
  };

  it("each user's overdue items go to their own devices only, logged under them", async () => {
    second();
    at("2026-12-10T15:00:00Z");
    expect((await tick()).status).toBe(200);
    const to = (endpoint: string) => state.sent.filter((x) => x.endpoint === endpoint).map((x) => x.payload.body);
    expect(to("https://push.example/theirs")).toEqual(["Their errand (due Dec 1)"]);
    expect(to("https://push.example/phone")).toEqual(["Renew passport, Email Stripe"]);
    expect(logged("overdue").map((l) => [l.user_id, l.item_key]).sort()).toEqual([[SECOND, "q1"], [OWNER, "r1"], [OWNER, "r2"]].sort());
  });

  it("chess goes by each user's own chess.com username: with none set, chess on sends nothing and moves no mark", async () => {
    second();
    state.games = [game(1_765_100_000)];
    at("2026-12-10T15:00:00Z");
    await tick();
    expect(state.chessFor).toEqual([]); // the owner's chess is off in push settings; the second user has no username
    expect(state.sent.filter((x) => x.payload.tag === "chess")).toEqual([]);
    expect(state.db.push_settings.find((p) => p.user_id === SECOND)!.chess_since).toBeNull();
  });

  it("a second user with a username gets their own games, under their own mark", async () => {
    second();
    state.db.settings.find((r) => r.user_id === SECOND)!.chess_username = "magnus_c";
    state.games = [game(1_765_100_000)];
    at("2026-12-10T15:00:00Z");
    await tick();
    expect(state.chessFor).toEqual(["magnus_c"]);
    expect(state.db.push_settings.find((p) => p.user_id === SECOND)!.chess_since).toBe(1_765_100_000);
    expect(state.db.push_settings.find((p) => p.user_id === OWNER)!.chess_since).toBeNull();
  });

  it("a disabled account gets nothing, and isn't even run", async () => {
    second();
    state.db.account_access = [{ user_id: SECOND, disabled_at: "2026-12-09T00:00:00Z", tokens_revoked_at: "2026-12-09T00:00:00Z" }];
    at("2026-12-10T15:00:00Z");
    const res = await tick();
    expect(((await res.json()) as { users: { userId: string }[] }).users.map((u) => u.userId)).toEqual([OWNER]);
    expect(state.sent.filter((x) => x.endpoint === "https://push.example/theirs")).toEqual([]);
  });

  it("one user failing doesn't stop the next: the owner still gets theirs, and the failure is reported", async () => {
    second();
    state.db.settings = state.db.settings.filter((r) => r.user_id !== SECOND);
    at("2026-12-10T15:00:00Z");
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await tick();
    quiet.mockRestore();
    expect(res.status).toBe(500);
    expect(await res.json()).toMatchObject({ users: [{ userId: OWNER, errors: [] }, { userId: SECOND, errors: ["couldn't read settings"] }] });
    expect(state.sent.map((x) => x.endpoint).sort()).toEqual(["https://push.example/laptop", "https://push.example/phone"]);
  });
});
