// @vitest-environment happy-dom
// The Recruiting overview's summary is a closed fold like Preparation's and Callbacks' (the fold
// design merge missed it: the component landed after that branch started). Its row names the
// period and the lines inside, and a failed load says so on the row and inside.

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
let tables: Record<string, Row[]> = {};
let failing = false;
const query = (table: string) => {
  const filters: ((r: Row) => boolean)[] = [];
  let head = false;
  const b: Record<string, unknown> = {};
  b.select = (_c: string, o?: { head?: boolean }) => ((head = !!o?.head), b);
  for (const m of ["order", "limit", "or", "in", "not", "eq"]) b[m] = () => b;
  b.is = (k: string, v: unknown) => (v === null && filters.push((r) => r[k] == null), b);
  b.gte = (k: string, v: string) => (filters.push((r) => String(r[k]) >= v), b);
  b.lte = (k: string, v: string) => (filters.push((r) => String(r[k]) <= v), b);
  b.then = (ok: (v: unknown) => unknown) => {
    if (failing) return Promise.resolve({ data: null, error: { code: "XX000", message: "down" } }).then(ok);
    const rows = (tables[table] ?? []).filter((r) => filters.every((f) => f(r)));
    return Promise.resolve(head ? { data: null, count: rows.length, error: null } : { data: rows, error: null }).then(ok);
  };
  return b;
};
const client = {
  from: query,
  rpc: async () => ({ data: [], error: null }),
  auth: { getClaims: async () => ({ data: null }), getSession: async () => ({ data: { session: null } }) },
};
vi.mock("@/utils/supabase/client", () => ({ createClient: () => client }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { RecruitingPeriodSummary } = await import("@/components/recruiting/RecruitingPeriodSummary");

let cleanup: (() => Promise<void>) | null = null;
afterEach(async () => {
  await cleanup?.();
  cleanup = null;
  failing = false;
});

async function render() {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  await act(async () => root.render(createElement(RecruitingPeriodSummary, { modules: [], today: "2026-12-23", applications: true, prep: false })));
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
  await act(async () => new Promise((r) => setTimeout(r, 0)));
  return container.querySelector('details[aria-label="Summary"]') as HTMLDetailsElement;
}

it("is a closed fold whose row reads the period's lines", async () => {
  tables = {
    opportunities_v1: [
      { stage: "applied", closure_reason: null, applied_on: "2026-12-21", application_id: "a1", status_label: "Applied" },
      { stage: "offer", closure_reason: null, applied_on: "2026-11-02", application_id: "a2", status_label: "Offer" },
    ],
    callbacks: [], interview_events: [], interview_event_changes: [], prep_activity_types: [], prep_entries: [],
  };
  const fold = await render();
  expect(fold).not.toBeNull();
  expect(fold.open).toBe(false);
  expect(fold.querySelector(".fold-summary")!.textContent).toBe("This week · Applications sent: 1 · Nothing logged · Offers now: 1");
  expect(fold.textContent).toContain("What you did");
});

it("a failed load says so on the row and offers a retry inside", async () => {
  failing = true;
  const fold = await render();
  expect(fold.querySelector(".fold-summary")!.textContent).toBe("Couldn’t load");
  expect(fold.textContent).toContain("Couldn’t load the summary.");
  expect([...fold.querySelectorAll("button")].some((b) => /try again|retry/i.test(b.textContent ?? ""))).toBe(true);
});
