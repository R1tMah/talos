// @vitest-environment happy-dom
// Hiding Preparation and restoring it is symmetric: the tools (LeetCode, the mocks) on at the
// moment of hiding come back with it, a tool already off stays off, and so does one turned on and
// off again in between. Against a stand-in database whose set_tab_archived and
// save_dashboard_layout log to public.actions the way the SQL does (one created_at per call).

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DashboardDraft } from "@/lib/dashboardDraft";
import type { Json } from "@/lib/database.types";

type Row = { created_at: string; table_name: string; before: Json; after: Json };
let archived: string[] = [];
let log: Row[] = [];
let tick = 0;
let failActions = false;

const now = () => `2026-12-27T10:00:${String(++tick).padStart(2, "0")}.5+00:00`;
function setTabArchived(tab: string, on: boolean, at: string) {
  const before = [...archived];
  archived = on ? [...new Set([...archived, tab])].sort() : archived.filter((t) => t !== tab);
  if (before.join() === archived.join()) return "unchanged";
  log.push({ created_at: at, table_name: "settings", before: { archived_tabs: before }, after: { archived_tabs: [...archived] } });
  return "saved";
}

const has = (j: Json, tab: string) => ((j as { archived_tabs?: string[] } | null)?.archived_tabs ?? []).includes(tab);
const query = (table: string) => {
  const filters: ((r: Row) => boolean)[] = [];
  let asc = true, limit = Infinity;
  const b: Record<string, unknown> = {};
  b.select = () => b;
  b.is = () => b;
  b.eq = (k: string, v: unknown) => (filters.push((r) => (r as Record<string, unknown>)[k] === v), b);
  b.contains = (k: "before" | "after", v: { archived_tabs: string[] }) => (filters.push((r) => v.archived_tabs.every((t) => has(r[k], t))), b);
  b.not = (k: "before" | "after", _op: string, v: string) => {
    const want = (JSON.parse(v) as { archived_tabs: string[] }).archived_tabs;
    filters.push((r) => !want.every((t) => has(r[k], t)));
    return b;
  };
  b.gte = (k: "created_at", v: string) => (filters.push((r) => r[k] >= v), b);
  b.order = (_k: string, o?: { ascending?: boolean }) => ((asc = o?.ascending !== false), b);
  b.limit = (n: number) => ((limit = n), b);
  b.maybeSingle = () => b;
  b.then = (ok: (v: unknown) => unknown) => {
    if (table === "actions") {
      if (failActions) return Promise.resolve({ data: null, error: { message: "down" } }).then(ok);
      const rows = log.filter((r) => filters.every((f) => f(r))).sort((x, y) => (asc ? 1 : -1) * x.created_at.localeCompare(y.created_at));
      return Promise.resolve({ data: rows.slice(0, limit), error: null }).then(ok);
    }
    if (table === "dashboard_order") return Promise.resolve({ data: { card_ids: ["weight", "prep"] }, error: null }).then(ok);
    return Promise.resolve({ data: [], error: null }).then(ok);
  };
  return b;
};
const client = {
  from: query,
  rpc: async (fn: string, args: Record<string, unknown>) => {
    if (fn === "set_tab_archived") return { data: { status: setTabArchived(args.p_tab as string, args.p_archived as boolean, now()) }, error: null };
    if (fn === "save_dashboard_layout") {
      const at = now();
      for (const t of args.p_archive as string[]) setTabArchived(t, true, at);
      for (const t of args.p_unarchive as string[]) setTabArchived(t, false, at);
      return { data: null, error: null };
    }
    throw new Error(fn);
  },
};
vi.mock("@/utils/supabase/client", () => ({ createClient: () => client }));

const { archiveTabsTogether } = await import("@/lib/archiveTabsTogether");
const { setTabArchived: setArchived } = await import("@/lib/archivedTabs");
const { loadPrepHiddenWith } = await import("@/lib/prep/loadPrepHiddenWith");
const { readSavedLayout } = await import("@/lib/readSavedLayout");
const { unarchiveTo } = await import("@/lib/unarchiveTo");
const { setDraftArchived } = await import("@/lib/setDraftArchived");
const { restoreDraftTab } = await import("@/lib/restoreDraftTab");
const { dashboardDraftChanges } = await import("@/lib/dashboardDraftChanges");
const { SPECIALIST_TABS } = await import("@/lib/SPECIALIST_TABS");
const { prepHiddenWith } = await import("@/lib/prep/prepHiddenWith");

/** Restore as /tabs/prep's hidden bar does: what was hidden with Preparation comes back with it. */
async function restore(owner = true) {
  const also = await loadPrepHiddenWith(new Set(archived), owner);
  expect(also).not.toBeNull();
  expect(await unarchiveTo("prep", "stay", (await readSavedLayout())!, also!)).toBe(true);
  return also;
}

/** Home's Edit dashboard: Hide on Preparation's card, then Done. */
async function hideFromHome() {
  const base: DashboardDraft = { order: ["weight", "prep"], groups: [], homeCards: null, archived: [...archived] };
  const draft = ["prep", ...SPECIALIST_TABS].reduce((d, t) => setDraftArchived(d, t, true), base);
  await client.rpc("save_dashboard_layout", dashboardDraftChanges(base, draft)!);
}

beforeEach(() => {
  archived = ["aiassisted", "contacts"];
  log = [];
  tick = 0;
  failActions = false;
});

describe("restoring Preparation", () => {
  it("brings back the tools hidden with it from its screen, and leaves one already off off", async () => {
    expect(await archiveTabsTogether(["prep", "leetcode", "sysdesign", "behavioral"])).toBe(true);
    expect(archived).toEqual(["aiassisted", "behavioral", "contacts", "leetcode", "prep", "sysdesign"]);
    expect(await restore()).toEqual(["leetcode", "sysdesign", "behavioral"]);
    expect(archived).toEqual(["aiassisted", "contacts"]);
  });

  it("does the same after hiding its card on Home, which archives the tools in alphabetical order", async () => {
    await hideFromHome();
    expect(archived).toEqual(["aiassisted", "behavioral", "contacts", "leetcode", "prep", "sysdesign"]);
    await restore();
    expect(archived).toEqual(["aiassisted", "contacts"]);
  });

  it("leaves off a tool turned on and off again while Preparation was hidden", async () => {
    await hideFromHome();
    await setArchived("leetcode", false);
    await setArchived("leetcode", true);
    expect(await restore()).toEqual(["sysdesign", "behavioral"]);
    expect(archived).toEqual(["aiassisted", "contacts", "leetcode"]);
  });

  it("brings back only the log when Preparation alone was turned off", async () => {
    await setArchived("prep", true);
    await setArchived("leetcode", true);
    expect(await restore()).toEqual([]);
    expect(archived).toEqual(["aiassisted", "contacts", "leetcode"]);
  });

  it("goes by the latest hide, and never offers Behavioral to anyone but the owner", async () => {
    await archiveTabsTogether(["prep", "sysdesign"]);
    await setArchived("prep", false);
    await hideFromHome();
    expect(await loadPrepHiddenWith(new Set(archived), false)).toEqual(["leetcode"]);
    // Given the whole log, not only what the loader reads since the latest hide.
    expect(prepHiddenWith(log, new Set(archived), true)).toEqual(["leetcode", "behavioral"]);
  });

  it("says when the log can't be read", async () => {
    await hideFromHome();
    failActions = true;
    expect(await loadPrepHiddenWith(new Set(archived), true)).toBeNull();
  });
});

describe("restoring Preparation on Home while editing", () => {
  it("takes the tools with it, whether hidden earlier or in the same edit", () => {
    const base: DashboardDraft = { order: ["weight"], groups: [], homeCards: null, archived: ["aiassisted", "leetcode", "prep", "sysdesign"] };
    expect(restoreDraftTab(base, "prep", "main", [], ["leetcode"]).archived).toEqual(["aiassisted", "sysdesign"]);
  });
});
