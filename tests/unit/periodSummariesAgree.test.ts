// @vitest-environment happy-dom
// 9E-06 across screens: the Callbacks summary counts what came back (loadPeriodMetrics). Canceled
// is never held, and a scheduled event whose time passed unmarked isn't counted. Preparation's
// summary picks periods the same way but counts effort only: outcomes stay on Callbacks (owner
// decision 2026-12-27), so the same period shows none of them there.

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
let tables: Record<string, Row[]> = {};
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
const { EventPeriodSummary } = await import("@/components/interviews/EventPeriodSummary");
const { PrepPeriodSummary } = await import("@/components/prep/PrepPeriodSummary");

const TODAY = "2026-12-24";
const at = (d: string) => `${d}T15:00:00Z`;
const cb = (id: string, d: string, kind: string) => ({ id, logical_date: d, kind, company: "City Library", application_id: null, created_at: at(d), deleted_at: null });
const ev = (callbackId: string, status: string) => ({
  id: `e-${callbackId}`, callback_id: callbackId, status, starts_at: null, time_zone: null, opportunity_id: null, round_label: null, duration_minutes: null,
  meeting_details: null, contact_details: null, prep_notes: null, reminder_id: null, created_at: at("2026-12-01"), deleted_at: null,
});

let cleanup: (() => Promise<void>) | null = null;
afterEach(async () => {
  await cleanup?.();
  cleanup = null;
});

it("for the same period, Callbacks gives the outcome lines and Preparation none of them", async () => {
  tables = {
    callbacks: [
      cb("held", "2026-12-10", "Interview"),
      cb("canceled", "2026-12-12", "Assessment"),
      cb("unmarked", "2026-12-20", "Recruiter screen"),
      cb("old-oa", "2026-12-05", "OA"),
      cb("ahead", "2026-12-28", "Interview"),
      cb("november", "2026-11-28", "Interview"),
    ],
    interview_events: [ev("held", "completed"), ev("canceled", "canceled"), ev("unmarked", "scheduled"), ev("ahead", "scheduled")],
    interview_event_changes: [],
    prep_activity_types: [],
    prep_entries: [],
    opportunities_v1: [{ stage: "offer", closure_reason: null }],
  };
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  await act(async () => root.render(createElement("div", null,
    createElement(EventPeriodSummary, { today: TODAY }),
    createElement(PrepPeriodSummary, { today: TODAY, modules: [] }))));
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
  const settle = () => act(async () => new Promise((r) => setTimeout(r, 0)));
  await settle();

  const callbacks = container.querySelector('details[aria-label="Events in a period"]')!;
  const prep = container.querySelector('details[aria-label="What you did"]')!;
  const month = (s: Element) => [...s.querySelectorAll("button")].find((b) => b.textContent === "This month")!;
  await act(async () => month(prep).click());
  await act(async () => month(callbacks).click());
  await settle();

  // Same words (Callbacks adds the recruiting cycle), same span read out.
  const words = (s: Element) => [...s.querySelectorAll(".seg button")].map((b) => b.textContent);
  expect(words(callbacks).filter((w) => w !== "This cycle")).toEqual(words(prep));
  expect(prep.textContent).toContain("Dec 1, 2026 – Dec 31, 2026");
  expect(callbacks.textContent).toContain("Dec 1, 2026 – Dec 31, 2026");

  const lines = (s: Element, sel: string) => [...s.querySelectorAll(sel)].map((e) => e.textContent);
  const fromCallbacks = lines(callbacks, "[aria-live] span");
  expect([...prep.querySelectorAll("h3")].map((h) => h.textContent)).toEqual(["What you did"]);
  expect(prep.textContent).toContain("is on Callbacks");
  // The OA counts as an assessment; canceled stays apart; the unmarked screen and the November one aren't counted.
  expect(fromCallbacks).toEqual(["Assessments: 1", "Interviews: 1", "Canceled: 1", "Offers now: 1"]);
  for (const line of fromCallbacks) expect(prep.textContent).not.toContain(line);
  // Both are closed folds whose row carries the period and its lines.
  const row = (s: Element) => s.querySelector(".fold-summary")!.textContent;
  expect((callbacks as HTMLDetailsElement).open).toBe(false);
  expect((prep as HTMLDetailsElement).open).toBe(false);
  expect(row(callbacks)).toBe("This month · Assessments: 1 · Interviews: 1 · Canceled: 1 · Offers now: 1");
  expect(row(prep)).toBe("This month · Nothing logged");

  // This week (Mon Dec 21 – Sun Dec 27) holds only the unmarked screen: nothing counted on either.
  const week = (s: Element) => [...s.querySelectorAll("button")].find((b) => b.textContent === "This week")!;
  await act(async () => week(prep).click());
  await act(async () => week(callbacks).click());
  await settle();
  expect(callbacks.textContent).toContain("Dec 21, 2026 – Dec 27, 2026");
  expect(lines(callbacks, "[aria-live] span")).toEqual(["Nothing logged", "Offers now: 1"]);
  expect(row(callbacks)).toBe("This week · Nothing logged · Offers now: 1");
  expect(row(prep)).toBe("This week · Nothing logged");
});
