// @vitest-environment happy-dom
// How many round trips Home waits for before it draws its cards, measured on the real dashboard
// hooks with a fake Supabase that holds every call until the test releases it. One "wave" is
// everything pending, released together, so the number of waves is the number of sequential
// round trips. The fake keeps what save_tracker_group and save_dashboard_layout save.
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

type Row = { id: string; name: string; icon: string; member_ids: string[]; rows: unknown };
const db = vi.hoisted(() => ({
  pending: [] as { name: string; resolve: () => void }[],
  log: [] as string[],
  order: null as string[] | null,
  groups: [] as { id: string; name: string; icon: string; member_ids: string[]; rows: unknown }[],
}));

vi.mock("next/link", () => ({ default: ({ children, href }: { children: unknown; href: string }) => createElement("a", { href }, children as never) }));
vi.mock("@/utils/supabase/client", () => {
  const answer = (name: string, args: Record<string, unknown> | undefined, single: string): unknown => {
    if (name === "dashboard_order") return db.order ? { card_ids: db.order } : null;
    if (name === "tracker_groups") return db.groups;
    if (name === "settings") return { archived_tabs: [], chess_username: null, user_id: "u" };
    if (name === "rpc:is_owner") return false;
    if (name === "rpc:targets_for") return { calorie_target: 2000, protein_target_g: 150 };
    if (name === "rpc:save_tracker_group") {
      const a = args!;
      db.groups = [...db.groups.filter((g) => g.id !== a.p_id), { id: a.p_id as string, name: a.p_name as string, icon: a.p_icon as string, member_ids: a.p_member_ids as string[], rows: a.p_rows }];
      db.order = a.p_card_ids as string[];
      return null;
    }
    if (name === "rpc:save_dashboard_layout") {
      const a = args!;
      const changed = a.p_groups as Row[];
      db.groups = [...db.groups.filter((g) => !changed.some((c) => c.id === g.id) && !(a.p_removed_group_ids as string[]).includes(g.id)), ...changed];
      db.order = a.p_card_ids as string[];
      return null;
    }
    return single === "no" ? [] : single === "single" ? {} : null;
  };
  const chain = (name: string, args?: Record<string, unknown>): unknown => {
    let single = "no";
    let p: Promise<unknown> | null = null;
    const call = () => new Promise((resolve) => {
      db.log.push(name);
      db.pending.push({ name, resolve: () => resolve({ data: answer(name, args, single), error: null, count: 0 }) });
    });
    const proxy: unknown = new Proxy({}, {
      get: (_, prop) => {
        if (prop === "then") return (ok: (v: unknown) => void, no: (e: unknown) => void) => (p ??= call()).then(ok, no);
        if (prop === "single") return () => ((single = "single"), proxy);
        if (prop === "maybeSingle") return () => ((single = "maybe"), proxy);
        return () => proxy;
      },
    });
    return proxy;
  };
  const client = {
    from: (t: string) => chain(t),
    rpc: (f: string, args?: Record<string, unknown>) => chain(`rpc:${f}`, args),
    auth: {
      getUser: async () => ({ data: { user: { id: "u" } }, error: null }),
      getSession: async () => ({ data: { session: { user: { id: "u" } } }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    },
  };
  return { createClient: () => client };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  db.pending = [];
  db.log = [];
  db.order = [];
  db.groups = [];
  window.matchMedia = (() => ({ matches: true, addEventListener() {}, removeEventListener() {} })) as never;
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});
afterEach(async () => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await act(async () => root.unmount());
  container.remove();
});

const settle = async () => {
  for (let k = 0; k < 30; k++) await Promise.resolve();
};
/** Releases waves until `until` holds; answers each wave's calls. */
async function waves(until: () => boolean) {
  const out: string[][] = [];
  await act(settle);
  for (let i = 0; i < 30 && !until(); i++) {
    const batch = db.pending.splice(0);
    out.push(batch.map((c) => c.name));
    await act(async () => {
      batch.forEach((c) => c.resolve());
      await settle();
    });
  }
  return out;
}
const drained = () => db.pending.length === 0;
const cardsDrawn = () => !container.textContent!.includes("Loading dashboard") && container.querySelector(".grid-2") !== null;
const seedSaves = (calls: string[]) => calls.filter((c) => c === "rpc:save_tracker_group").length;
const remembered = (key: string) => JSON.parse(localStorage.getItem(key) ?? "null")?.data;

async function mountHome() {
  const { DashboardLayout } = await import("@/components/DashboardLayout");
  const { useDashboardCards } = await import("@/lib/useDashboardCards");
  function Home() {
    const { layout } = useDashboardCards();
    return createElement("main", null, createElement(DashboardLayout, layout));
  }
  await act(async () => root.render(createElement(Home)));
}

/** A new user's dashboard step, through Continue, then gone (Go to Home comes later). */
async function onboardingDashboardStep() {
  const { DashboardStep } = await import("@/components/onboarding/DashboardStep");
  await act(async () => root.render(createElement(DashboardStep, { saved: [], kept: null, intents: ["job"], onDone: () => {}, onDirty: () => {}, onPicks: () => {} })));
  const button = () => [...container.querySelectorAll("button")].find((b) => b.textContent === "Continue");
  await waves(() => !!button() && !button()!.disabled);
  await act(async () => button()!.click());
  await waves(drained);
  await act(async () => root.unmount());
  root = createRoot(container);
}

it("a never-grouped account groups on Home first: 7 round trips in a row before its cards", async () => {
  await mountHome();
  const w = await waves(cardsDrawn);
  expect(w.map((x) => (x.length > 1 ? "reads" : x[0]))).toEqual([
    "reads", ...Array(5).fill("rpc:save_tracker_group"), "tracker_groups",
  ]);
});

it("onboarding's dashboard step does the grouping, so Home after it draws at once and never groups", async () => {
  await onboardingDashboardStep();
  expect(db.order).toContain("@seeded/v1");
  db.log = [];
  await mountHome();
  expect(cardsDrawn()).toBe(true);
  await waves(drained);
  expect(db.log.length).toBeGreaterThan(0);
  expect(seedSaves(db.log)).toBe(0);
  expect(container.textContent).not.toContain("Loading dashboard");
});

it("draws the cards from a remembered order with the marker before any read lands", async () => {
  const entry = (data: unknown) => JSON.stringify({ v: 2, at: Date.now(), data });
  localStorage.setItem("talos.cache.dashboardOrder", entry(["runs", "@seeded/v1"]));
  localStorage.setItem("talos.cache.trackerGroups", entry([]));
  localStorage.setItem("talos.archivedTabs", "[]");
  db.order = ["runs", "@seeded/v1"];
  await mountHome();
  expect(db.pending.length).toBeGreaterThan(0);
  expect(cardsDrawn()).toBe(true);
  expect(container.querySelector('a[href="/tabs/runs"]')).not.toBeNull();
});

it("on another device, an account grouped already draws after one round of reads", async () => {
  db.order = ["runs", "@seeded/v1"];
  await mountHome();
  expect(await waves(cardsDrawn)).toHaveLength(1);
});

it("Home's own grouping leaves the grouped order and groups remembered for the next visit", async () => {
  await mountHome();
  await waves(drained);
  expect(db.groups.length).toBeGreaterThan(0);
  expect(remembered("talos.cache.dashboardOrder")).toEqual(db.order);
  expect(remembered("talos.cache.dashboardOrder")).toContain("@seeded/v1");
  expect(remembered("talos.cache.trackerGroups").map((g: { id: string }) => g.id)).toEqual(db.groups.map((g) => g.id));
});

it("logs one timing line in development once the cards are drawn and every read is fresh", async () => {
  vi.stubEnv("NODE_ENV", "development");
  const info = vi.spyOn(console, "info").mockImplementation(() => {});
  await onboardingDashboardStep();
  await mountHome();
  expect(info).not.toHaveBeenCalled();
  await waves(drained);
  expect(info).toHaveBeenCalledTimes(1);
  expect(info.mock.calls[0][0]).toMatch(/^\[home\] first cards \d+ ms, fresh \d+ ms, seeded: no, cache: warm$/);
});

it("logs nothing outside staging and development", async () => {
  const info = vi.spyOn(console, "info").mockImplementation(() => {});
  await mountHome();
  await waves(drained);
  expect(info).not.toHaveBeenCalled();
});
