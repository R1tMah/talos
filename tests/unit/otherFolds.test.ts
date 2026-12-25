// @vitest-environment happy-dom
// The fold design beyond the job page: Finances' Connections and Saved spendings, Watch's Hidden
// sources and a curriculum's replaced modules. Each is a closed Disclosure whose row says the
// useful fact, with nothing interactive in its summary and its actions in its body. Connections
// opens by itself only when a bank needs the owner; the rest always start closed.
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Connection } from "@/lib/finances";
import type { SavedSpend } from "@/lib/spendingData";

let saved: SavedSpend[] | null = [];
let curriculum: Record<string, unknown>;

vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("next/link", async () => {
  const { createElement } = await import("react");
  return { default: ({ href, children, ...rest }: { href: string; children: unknown }) => createElement("a", { href, ...rest }, children as never) };
});
vi.mock("next/navigation", () => ({ useParams: () => ({ id: "c1" }), useRouter: () => ({ push: () => {} }) }));
vi.mock("@/lib/spendingData", async (orig) => ({
  ...(await orig<typeof import("@/lib/spendingData")>()),
  useSavedSpends: () => ({ rows: saved, meals: [], failed: false, reload: async () => {} }),
}));
vi.mock("@/lib/useOwnerList", () => ({ useOwnerList: () => ({ list: [] }) }));
vi.mock("@/lib/learning/data", async (orig) => ({
  ...(await orig<typeof import("@/lib/learning/data")>()),
  useCurriculums: () => ({ rows: [curriculum], failed: false, reload: () => {} }),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { PlaidConnections } = await import("@/components/PlaidConnections");
const { SavedSpends } = await import("@/components/SavedSpends");
const { HiddenSources } = await import("@/components/watch/HiddenSources");
const { default: CurriculumPage } = await import("@/app/tabs/learning/[id]/page");
const { connectionsFold } = await import("@/lib/folds/connectionsFold");
const { namesSummary } = await import("@/lib/folds/namesSummary");

let cleanup: (() => Promise<void>) | null = null;
afterEach(async () => {
  await cleanup?.();
  cleanup = null;
});
async function render(el: ReturnType<typeof createElement>) {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  await act(async () => root.render(el));
  for (let i = 0; i < 4; i++) await act(async () => new Promise((r) => setTimeout(r, 0)));
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
  return container;
}

/** A fold as the owner sees it closed: title, summary, open or not, and what its body holds. */
function fold(page: HTMLElement, label: string) {
  const d = page.querySelector<HTMLDetailsElement>(`details.fold[aria-label="${label}"]`) ?? [...page.querySelectorAll<HTMLDetailsElement>("details.fold")].find((x) => x.querySelector(".fold-title")?.textContent === label);
  if (!d) throw new Error(`No fold "${label}" in: ${page.innerHTML}`);
  const summary = d.querySelector("summary")!;
  return {
    title: summary.querySelector(".fold-title")?.textContent,
    summary: summary.querySelector(".fold-summary")?.textContent,
    open: d.open,
    controlsInSummary: summary.querySelectorAll("button, a, input, select").length,
    buttons: [...d.querySelectorAll(".fold-body button")].map((b) => b.getAttribute("aria-label") ?? b.textContent?.trim()),
    text: d.querySelector(".fold-body")!.textContent,
  };
}

const conn = (over: Partial<Connection> = {}): Connection => ({
  id: "k1", env: "production", kind: "checking", institution: "PNC", status: "ok", errorCode: null, lastSyncedAt: null, ...over,
});

describe("summary helpers", () => {
  it("names: the first two, then how many more", () => {
    expect(namesSummary([])).toBe("");
    expect(namesSummary(["Coffee"])).toBe("Coffee");
    expect(namesSummary(["Coffee", "Gas"])).toBe("Coffee, Gas");
    expect(namesSummary(["Coffee", "Gas", "Rent", "Gym"])).toBe("Coffee, Gas +2");
  });

  it("connections: not connected, connected, or the first problem, which opens the fold", () => {
    const labels = { checking: "PNC Checking", investments: "Vanguard" };
    expect(connectionsFold([], labels)).toEqual({ summary: "Not connected", open: false });
    expect(connectionsFold([conn()], labels)).toEqual({ summary: "PNC · Connected", open: false });
    expect(connectionsFold([conn({ institution: null })], labels)).toEqual({ summary: "PNC Checking · Connected", open: false });
    expect(connectionsFold([conn(), conn({ id: "k2", status: "login_required" })], labels)).toEqual({ summary: "PNC · Sign in again", open: true });
    expect(connectionsFold([conn({ status: "pending_expiration" })], labels).open).toBe(true);
    expect(connectionsFold([conn({ status: "error" })], labels)).toEqual({ summary: "PNC · Sync failed", open: true });
  });
});

describe("Finances > Connections", () => {
  it("nothing connected: closed, says so, Connect inside", async () => {
    const page = await render(createElement(PlaidConnections, { connections: [], onChange: () => {} }));
    expect(fold(page, "Bank connections")).toMatchObject({ title: "Connections", summary: "Not connected", open: false, controlsInSummary: 0, buttons: ["Connect"] });
  });

  it("a bank that's fine stays closed; one asking to sign in again opens it", async () => {
    let page = await render(createElement(PlaidConnections, { connections: [conn()], onChange: () => {} }));
    expect(fold(page, "Bank connections")).toMatchObject({ summary: "PNC · Connected", open: false, buttons: ["Sync", "Disconnect PNC"] });
    await cleanup!();
    page = await render(createElement(PlaidConnections, { connections: [conn({ status: "login_required" })], onChange: () => {} }));
    expect(fold(page, "Bank connections")).toMatchObject({ summary: "PNC · Sign in again", open: true, controlsInSummary: 0, buttons: ["Sign in", "Sync", "Disconnect PNC"] });
  });
});

const spend = (id: string, name: string, amount: number | null): SavedSpend => ({ id, name, aliases: [], amount, category: "Food & drink", mealId: null, mealName: null });

describe("Finances > Spending > Saved", () => {
  beforeEach(() => {
    saved = [];
  });

  it("none saved: closed, 'None yet', one hint and Add", async () => {
    const page = await render(createElement(SavedSpends, { date: "2026-12-25", onDone: () => {} }));
    const f = fold(page, "Saved spendings");
    expect(f).toMatchObject({ title: "Saved", summary: "None yet", open: false, controlsInSummary: 0, buttons: ["Add"] });
    expect(f.text).toContain("log it with one tap");
  });

  it("some saved: closed, its row names them, each logs or edits from inside, no hint", async () => {
    saved = [spend("a", "Coffee", 6.07), spend("b", "Groceries", null), spend("c", "Transit fare", 2.9)];
    const page = await render(createElement(SavedSpends, { date: "2026-12-25", onDone: () => {} }));
    const f = fold(page, "Saved spendings");
    expect(f).toMatchObject({ summary: "Coffee, Groceries +1", open: false, controlsInSummary: 0 });
    expect(f.buttons).toEqual(["Log Coffee", "Edit Coffee", "Log Groceries", "Edit Groceries", "Log Transit fare", "Edit Transit fare", "Add"]);
    expect(f.text).not.toContain("one tap");
  });

  it("an earlier month shows no fold (logging is for today), as before", async () => {
    saved = [spend("a", "Coffee", 6.07)];
    const page = await render(createElement(SavedSpends, { date: null, onDone: () => {} }));
    expect(page.querySelector("details.fold")).toBeNull();
  });
});

describe("Watch > Hidden", () => {
  it("closed, names what's hidden, each opens or deletes from inside; nothing hidden, no fold", async () => {
    const sources = ["NFL", "Tech", "Green Line B"].map((title, i) => ({ id: `s${i}`, title, enabled: false }));
    let page = await render(createElement(HiddenSources, { sources, busy: false, onDelete: () => {} }));
    const f = fold(page, "Hidden");
    expect(f).toMatchObject({ title: "Hidden", summary: "NFL, Tech +1", open: false, controlsInSummary: 0, buttons: ["Delete NFL", "Delete Tech", "Delete Green Line B"] });
    expect([...page.querySelectorAll(".fold-body a")].map((a) => a.getAttribute("href"))).toEqual(["/watch/s0", "/watch/s1", "/watch/s2"]);
    await cleanup!();
    page = await render(createElement(HiddenSources, { sources: [], busy: false, onDelete: () => {} }));
    expect(page.querySelector("details")).toBeNull();
  });
});

describe("Learning > a curriculum's replaced modules", () => {
  const mod = (id: string, title: string) => ({ id, title, completedAt: null, date: null });
  beforeEach(() => {
    curriculum = {
      id: "c1", topic: "Spanish", title: "Spanish", goal: null, cadence: [1, 3, 5], status: "active", targetDate: null,
      modules: [mod("m1", "Greetings")], replaced: [], done: 0, next: null, finish: null, late: null,
    };
  });

  it("none replaced: no fold", async () => {
    const page = await render(createElement(CurriculumPage));
    expect(page.querySelector("details")).toBeNull();
  });

  it("replaced ones: one closed fold counting them, each module linked inside", async () => {
    curriculum.replaced = [mod("r1", "Old verbs"), mod("r2", "Old nouns")];
    const page = await render(createElement(CurriculumPage));
    expect(fold(page, "Replaced by Recalibrate")).toMatchObject({ summary: "2 modules", open: false, controlsInSummary: 0 });
    expect([...page.querySelectorAll(".fold-body a")].map((a) => a.textContent)).toEqual(["Old verbs", "Old nouns"]);
  });
});
