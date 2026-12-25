// @vitest-environment happy-dom
// Home draws the last known stats at once, then the fresh ones when the read lands; a failed read
// keeps what was shown, says it failed, and leaves the remembered answer alone.
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { logicalToday } from "@/lib/date";
import type { HomeStats } from "@/lib/homeStats";
import { countRecruiting } from "@/lib/recruiting/metrics/countRecruiting";

const db = vi.hoisted(() => ({ gate: null as null | Promise<void>, error: false, weight: 0, failing: new Set<string>() }));

// Every query builder: any chain of calls, then awaited. It answers once the test opens the gate.
vi.mock("@/utils/supabase/client", () => ({
  createClient: () => {
    const query = (table: string): unknown => new Proxy({}, {
      get: (_, prop) => prop === "then"
        ? (ok: (v: unknown) => void, no: (e: unknown) => void) => db.gate!.then(() => ({
          data: db.error || db.failing.has(table) ? null : table === "weights" ? [{ weight_lb: db.weight }] : [],
          count: 0,
          error: db.error || db.failing.has(table) ? { message: "down" } : null,
        })).then(ok, no)
        : () => query(table),
    });
    return { from: query, rpc: (name: string) => query(name) };
  },
}));

const KEY = "talos.cache.homeStats";
const stats = (latest: number): HomeStats => ({
  weight: { latest, thisWeek: null, lastWeek: null },
  nutrition: { cal: 0, p: 0, calTarget: 0, pTarget: 0, meals: 0, foods: 0 },
  leetcode: { week: 0, days: 0, redo: 0, total: 0 },
  applications: { total: 0, byStatus: {} },
  recruiting: countRecruiting({ today: "2026-12-17", opportunities: [], events: [], prepEntries: [] }),
  notes: Object.fromEntries(["uncategorized", "personal", "content", "journal", "talos", "sysdesign", "aiassisted"].map((k) => [k, { n: 0, week: 0, last: null }])) as HomeStats["notes"],
  customNotes: {},
  lifts: { week: 0, last: null },
  runs: { week: 0, miles: 0, last: null },
});
const remembered = () => JSON.parse(localStorage.getItem(KEY) ?? "null")?.data?.stats?.weight?.latest;

let open: () => void;
let container: HTMLElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  localStorage.setItem(KEY, JSON.stringify({ v: 4, at: Date.now(), data: { day: logicalToday(), stats: stats(180) } }));
  db.gate = new Promise((r) => (open = r));
  db.error = false;
  db.failing.clear();
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

async function mount() {
  const { useHomeStats } = await import("@/lib/homeStats");
  function Probe() {
    const { data, failed, recruitingFailed } = useHomeStats();
    return createElement("p", null, `${data?.weight.latest ?? "none"} ${failed ? "failed" : "ok"}${recruitingFailed ? " recruiting-failed" : ""}`);
  }
  await act(async () => root.render(createElement(Probe)));
}

it("shows the remembered stats before the read lands, then the fresh ones, and remembers those", async () => {
  db.weight = 175;
  await mount();
  expect(container.textContent).toBe("180 ok");
  await act(async () => open());
  expect(container.textContent).toBe("175 ok");
  expect(remembered()).toBe(175);
});

it("keeps the remembered stats when the read fails, says so, and doesn't overwrite them", async () => {
  db.error = true;
  await mount();
  await act(async () => open());
  expect(container.textContent).toBe("180 failed");
  expect(remembered()).toBe(180);
});

it("ignores stats remembered on another day", async () => {
  localStorage.setItem(KEY, JSON.stringify({ v: 4, at: Date.now(), data: { day: "2000-01-01", stats: stats(180) } }));
  await mount();
  expect(container.textContent).toBe("none ok");
});

it("a failed recruiting read fails only the recruiting stats, and isn't remembered as a count", async () => {
  db.weight = 175;
  db.failing.add("opportunities_v1");
  await mount();
  await act(async () => open());
  expect(container.textContent).toBe("175 ok recruiting-failed");
  const kept = JSON.parse(localStorage.getItem(KEY)!).data.stats;
  expect(kept.weight.latest).toBe(175);
  expect(kept.recruiting).toBeNull();
  expect(kept.applications).toBeNull();
});
