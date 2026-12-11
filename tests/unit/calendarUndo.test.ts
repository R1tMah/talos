// Undo for calendar events chat adds: the saved card remembers Google's event id, and
// the undo route deletes it (primary calendar only; already-deleted counts as undone).

import { beforeEach, describe, expect, it, vi } from "vitest";

const g = vi.hoisted(() => ({
  created: [] as unknown[],
  deleted: [] as [string, string][],
  deleteError: null as Error | null,
  owner: true,
  googleOn: true,
  filters: [] as [string, unknown][],
}));
const USER = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";

vi.mock("@/utils/supabase/admin", () => ({
  createAdminClient: () => ({
    from: () => {
      const q = {
        select: () => q,
        eq: (c: string, v: unknown) => (g.filters.push([c, v]), q),
        then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok),
      };
      return q;
    },
  }),
}));
vi.mock("@/lib/watch/refresh", () => ({ refreshWatch: async () => [] }));
vi.mock("@/lib/agent/server", () => ({ sessionUser: async () => (g.owner ? { db: {}, userId: USER } : null) }));
vi.mock("@/lib/features/featureOn", () => ({ featureOn: async () => g.googleOn }));
vi.mock("@/lib/google/googleAccountFor", () => ({ googleAccountFor: (userId: string) => ({ admin: {}, userId }) }));
vi.mock("@/lib/google/calendar", () => ({
  NeedsWriteAccess: class extends Error {},
  createEvent: async (_a: unknown, _tz: string, e: unknown) => (g.created.push(e), { id: "evt123", link: "L" }),
  deleteEvent: async (_a: unknown, cal: string, id: string) => {
    if (g.deleteError) throw g.deleteError;
    g.deleted.push([cal, id]);
  },
}));

const { commitCard } = await import("@/lib/agent/run");
const { POST } = await import("@/app/api/google/events/undo/route");

const db = {
  from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { timezone: "America/New_York" } }) }) }) }),
  rpc: async (fn: string, args: { p_feature: string }) => ({ data: fn === "feature_on" && args.p_feature === "google" && g.googleOn, error: null }),
  auth: { getClaims: async () => ({ data: { claims: { sub: USER } } }) },
} as never;
const post = (body: unknown) => POST(new Request("http://x/api/google/events/undo", { method: "POST", body: JSON.stringify(body) }));

beforeEach(() => {
  g.created = [];
  g.deleted = [];
  g.deleteError = null;
  g.owner = true;
  g.googleOn = true;
  g.filters = [];
});

describe("calendar Undo", () => {
  it("the saved card carries Google's event id, so it gets an Undo", async () => {
    const resolved = { title: "system design mock interview", date: "2026-10-31", start: "17:00", end: null, allDay: false, location: null, weekly: true, until: null, count: null };
    const cards = await commitCard("add_event", resolved, { db, archived: new Set() }, async () => "p1");
    expect(cards).toEqual([
      { kind: "saved", label: "Calendar: system design mock interview, Every Saturday, 5:00 PM", actionId: null, googleEvent: { calendarId: "primary", eventId: "evt123" } },
    ]);
    expect(g.created[0]).toMatchObject({ calendarId: "primary", weekly: { count: null } });
  });

  it("deletes the event from the primary calendar", async () => {
    const res = await post({ calendarId: "primary", eventId: "evt123" });
    expect(res.status).toBe(200);
    expect(g.deleted).toEqual([["primary", "evt123"]]);
    // Watch is refreshed from the signed-in user's calendar sources only.
    expect(g.filters).toEqual([["kind", "calendar"], ["user_id", USER]]);
  });

  it("an event already deleted in Google still counts as undone", async () => {
    g.deleteError = new Error("That event no longer exists in Google Calendar.");
    expect((await post({ calendarId: "primary", eventId: "evt123" })).status).toBe(200);
  });

  it("other failures are reported, not swallowed", async () => {
    g.deleteError = new Error("Google Calendar returned 500");
    const res = await post({ calendarId: "primary", eventId: "evt123" });
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "Google Calendar returned 500" });
  });

  it("with Google switched off: chat adds nothing and Undo deletes nothing", async () => {
    g.googleOn = false;
    const resolved = { title: "mock interview", date: "2026-10-31", start: "17:00", end: null, allDay: false, location: null, weekly: false, until: null, count: null };
    const cards = await commitCard("add_event", resolved, { db, archived: new Set() }, async () => "p1");
    expect(cards).toEqual([{ kind: "failed", detail: expect.stringMatching(/google is switched off/) }]);
    expect(g.created).toEqual([]);
    expect((await post({ calendarId: "primary", eventId: "evt123" })).status).toBe(403);
    expect(g.deleted).toEqual([]);
  });

  it("only a signed-in user, only the primary calendar, only a plain event id", async () => {
    expect((await post({ calendarId: "work@x.com", eventId: "evt123" })).status).toBe(400);
    expect((await post({ calendarId: "primary", eventId: "../calendars/x" })).status).toBe(400);
    expect((await post({ calendarId: "primary" })).status).toBe(400);
    g.owner = false;
    expect((await post({ calendarId: "primary", eventId: "evt123" })).status).toBe(401);
    expect(g.deleted).toEqual([]);
  });
});
