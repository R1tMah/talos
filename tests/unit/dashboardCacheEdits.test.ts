// @vitest-environment happy-dom
// Home draws the remembered dashboard layout at once, but nothing that saves a layout may start
// from it: an edit (and the first-load grouping) waits for this visit's reads, and the screens that
// save groups or the order outside Home never see the remembered values at all.
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ gate: null as null | Promise<void> }));

vi.mock("@/utils/supabase/client", () => ({
  createClient: () => {
    const answer = (table: string) => table === "dashboard_order"
      ? { data: { card_ids: ["weight", "@seeded/v1"] }, error: null }
      : { data: [{ id: "g1", name: "Fresh", icon: "book", member_ids: ["weight"], rows: {} }], error: null };
    const query = (table: string): unknown => new Proxy({}, {
      get: (_, prop) => prop === "then"
        ? (ok: (v: unknown) => void, no: (e: unknown) => void) => db.gate!.then(() => answer(table)).then(ok, no)
        : () => query(table),
    });
    return { from: query };
  },
}));

const entry = (data: unknown) => JSON.stringify({ v: 1, at: Date.now(), data });
let open: () => void;
let container: HTMLElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  localStorage.setItem("talos.cache.dashboardOrder", entry(["lifts", "@seeded/v1"]));
  localStorage.setItem("talos.cache.trackerGroups", entry([{ id: "g0", name: "Old", icon: "book", memberIds: ["lifts"], rows: {} }]));
  db.gate = new Promise((r) => (open = r));
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

it("shows the remembered layout at once, but an edit can start only once this visit's reads land", async () => {
  const { useDashboardDraft } = await import("@/lib/useDashboardDraft");
  const { useTrackerGroupList } = await import("@/lib/useTrackerGroupList");
  const archived = new Set<string>();
  function Probe() {
    const { groups, fresh, reload } = useTrackerGroupList({ cached: true });
    const dash = useDashboardDraft({
      groups, groupsFresh: fresh, reloadGroups: reload, archived, reloadArchived: async () => {},
      homeCards: null, replaceHomeCards() {}, customJournalIds: [],
    });
    return createElement("p", null, `view=${dash.view?.groups.map((g) => g.name)} saved=${dash.saved ? dash.saved.groups.map((g) => g.name) : "none"} fresh=${dash.fresh}`);
  }
  await act(async () => root.render(createElement(Probe)));
  expect(container.textContent).toBe("view=Old saved=none fresh=false");
  await act(async () => open());
  expect(container.textContent).toBe("view=Fresh saved=Fresh fresh=true");
});

it("the order and groups that other screens save from never start from the remembered ones", async () => {
  const { useDashboardOrder } = await import("@/lib/useDashboardOrder");
  const { useTrackerGroupList } = await import("@/lib/useTrackerGroupList");
  function Probe() {
    const { order } = useDashboardOrder();
    const { groups } = useTrackerGroupList();
    return createElement("p", null, `${order ?? "none"} ${groups?.map((g) => g.name) ?? "none"}`);
  }
  await act(async () => root.render(createElement(Probe)));
  expect(container.textContent).toBe("none none");
  await act(async () => open());
  expect(container.textContent).toBe("weight,@seeded/v1 Fresh");
});
