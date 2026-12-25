// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A stand-in database: reads resolve by table, every rpc is recorded with its args.
type Query = { table: string; single?: boolean };
let tables: (q: Query) => { data: unknown; error: unknown; count?: number } = () => ({ data: [], error: null });
let rpcAnswer: (fn: string, args: Record<string, unknown>) => { data: unknown; error: unknown } = () => ({ data: null, error: null });
const calls: { fn: string; args: Record<string, unknown> }[] = [];
// The events loader reads links through an rpc; only writes matter here.
const writes = () => calls.filter((c) => c.fn !== "interview_event_opportunities");
const query = (table: string) => {
  const q: Query = { table };
  const b: Record<string, unknown> = {};
  for (const m of ["select", "order", "limit", "gte", "lte", "in", "not", "gt", "or", "is", "eq"]) b[m] = () => b;
  b.maybeSingle = b.single = () => ((q.single = true), b);
  b.then = (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) => Promise.resolve(tables(q)).then(ok, bad);
  return b;
};
let userId = "u1";
const client = {
  from: query,
  rpc: async (fn: string, args: Record<string, unknown> = {}) => (calls.push({ fn, args }), rpcAnswer(fn, args)),
  auth: { getSession: async () => ({ data: { session: { user: { id: userId } } } }) },
};
vi.mock("@/utils/supabase/client", () => ({ createClient: () => client }));
const push = vi.fn();
const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace }), useParams: () => ({ id: "cb-passed" }) }));
vi.mock("next/link", async () => {
  const { createElement } = await import("react");
  return { default: ({ href, children, ...rest }: { href: string; children: unknown }) => createElement("a", { href, ...rest }, children as never) };
});
vi.mock("@/components/resume/CallbackJob", () => ({ CallbackJob: () => null }));
const toasts: { text: string; action?: { run: () => void } }[] = [];
const reverted: unknown[][] = [];
vi.mock("@/lib/undo", async (orig) => ({
  ...(await orig<typeof import("@/lib/undo")>()),
  showToast: (t: { text: string; action?: { run: () => void } }) => toasts.push(t),
  revertAll: async (...a: unknown[]) => void reverted.push(a),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { default: CallbackThreadPage } = await import("@/app/tabs/callbacks/[id]/page");

// Christmas Eve 2026, 03:00 UTC: still Dec 23 in Chicago, the user's zone, so "today" is the zone's day.
const NOW = new Date("2026-12-24T03:00:00Z");

const cb = (id: string, o: Record<string, unknown>) => ({
  id, company: "Acme", kind: "Interview", logical_date: "2026-12-10", application_id: null, score: null, outcome: null, debrief: null,
  created_at: "2026-12-01T00:00:00Z", deleted_at: null, user_id: "u", ...o,
});
const CALLBACKS = [
  cb("cb-passed", { company: "Harbor School", logical_date: "2026-12-20" }),
  cb("cb-written", { company: "Old Co", logical_date: "2026-12-02", debrief: "Went fine" }),
  cb("cb-ahead", { company: "Northwind Clinic", logical_date: "2027-01-05" }),
];
const base = (q: Query) => {
  if (q.table === "callbacks") return { data: q.single ? CALLBACKS[0] : CALLBACKS, error: null };
  if (q.table === "callback_counts") return { data: [{ kind: "Interview", n: 3 }], error: null };
  if (q.table === "settings") return { data: { timezone: "America/Chicago" }, error: null };
  return { data: [], error: null };
};
const missing = (q: Query) => (q.table.startsWith("interview_event") ? { data: null, error: { code: "PGRST205" } } : base(q));

let container: HTMLElement;
let root: ReturnType<typeof createRoot> | null;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  calls.length = 0;
  toasts.length = 0;
  reverted.length = 0;
  push.mockClear();
  replace.mockClear();
  localStorage.clear();
  userId = "u1";
  rpcAnswer = (fn) => (fn === "interview_event_opportunities" ? { data: [], error: null } : { data: null, error: null });
});
afterEach(async () => {
  await unmount();
  vi.useRealTimers();
  window.history.replaceState(null, "", "/");
});

const settle = () => act(async () => new Promise((r) => setTimeout(r, 0)));
async function render(el: ReturnType<typeof createElement>) {
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
  await act(async () => root!.render(el));
  for (let i = 0; i < 5; i++) await settle();
}
async function unmount() {
  if (!root) return;
  await act(async () => root!.unmount());
  root = null;
  container.remove();
}
const button = (label: string) =>
  [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === label || b.getAttribute("aria-label") === label);
const click = async (el: Element | undefined) => {
  if (!el) throw new Error("no such button");
  await act(async () => (el as HTMLElement).click());
  for (let i = 0; i < 4; i++) await settle();
};
const setValue = async (el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")!.set!.call(el, value);
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  });
};
const notes = () => document.querySelector<HTMLTextAreaElement>(".editor textarea")!;

describe("an event opened with ?debrief=1", () => {
  it("?debrief=1 opens the event's own editor, and Done writes to that callback, never a new one", async () => {
    tables = missing;
    window.history.replaceState(null, "", "/tabs/callbacks/cb-passed?debrief=1");
    rpcAnswer = (fn) => (fn === "set_debrief" ? { data: { status: "saved", row: {}, action_id: "a9" }, error: null } : { data: null, error: null });
    await render(createElement(CallbackThreadPage));
    expect(document.querySelector(".editor")!.getAttribute("aria-label")).toBe("Harbor School, Interview");
    await setValue(notes(), "Went long. ");
    await click(button("Done"));
    expect(writes().map((c) => [c.fn, c.args])).toEqual([["set_debrief", { p_id: "cb-passed", p_debrief: "Went long. " }]]);
    expect(replace).toHaveBeenCalledWith("/tabs/callbacks/cb-passed");
    expect(document.querySelector(".editor")).toBeNull();
  });

  it("without it, the event page shows the tap-to-write line and no editor", async () => {
    tables = missing;
    window.history.replaceState(null, "", "/tabs/callbacks/cb-passed");
    await render(createElement(CallbackThreadPage));
    expect(document.querySelector(".editor")).toBeNull();
    expect(button("Edit debrief")!.textContent).toBe("No debrief yet. Tap to write one.");
  });
});
