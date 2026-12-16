// The Watch refresh cron fetches every user's due sources; a disabled account's are skipped.
import { describe, expect, it, vi } from "vitest";

const fetched: string[] = [];
vi.mock("@/lib/watch/adapters", () => ({
  fetchNews: async (c: { who: string }) => (fetched.push(c.who), { items: [] }),
  fetchTeam: async () => ({}), fetchHeadlines: async () => ({}), fetchWeather: async () => ({}), fetchJobs: async () => ({}), fetchNewsletter: async () => ({}),
}));

import { refreshWatch } from "@/lib/watch/refresh";

type Row = Record<string, unknown>;
const tables: Record<string, Row[]> = {
  watch_sources: [
    { id: "a", user_id: "u-live", kind: "espn_news", title: "A", enabled: true, config: { who: "u-live" }, every_minutes: 15, tried_at: null },
    { id: "b", user_id: "u-off", kind: "espn_news", title: "B", enabled: true, config: { who: "u-off" }, every_minutes: 15, tried_at: null },
  ],
  account_access: [{ user_id: "u-off", disabled_at: "2026-12-11T00:00:00Z", tokens_revoked_at: "2026-12-11T00:00:00Z" }],
};
const db = {
  from: (t: string) => {
    const filters: ((r: Row) => boolean)[] = [];
    const q = {
      select: () => q,
      eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), q),
      in: (c: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[c])), q),
      not: (c: string, _op: string, v: unknown) => (filters.push((r) => (r[c] ?? null) !== v), q),
      update: () => q,
      then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: (tables[t] ?? []).filter((r) => filters.every((f) => f(r))), error: null }).then(ok),
    };
    return q;
  },
};

describe("Watch refresh and disabled accounts", () => {
  it("fetches only the sources of accounts that aren't disabled", async () => {
    const results = await refreshWatch(db as never);
    expect(results.map((r) => r.id)).toEqual(["a"]);
    expect(fetched).toEqual(["u-live"]);
  });
});

// Exercise shared refresh behavior with beta Watch explicitly enabled.
vi.mock("@/lib/flags", () => ({ FLAGS: { betaWatch: true } }));
