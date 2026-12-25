// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OpportunityChoice } from "@/lib/interviews/OpportunityChoice";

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
const back = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace, back }), useParams: () => ({ id: "cb-passed" }) }));
vi.mock("next/link", async () => {
  const { createElement } = await import("react");
  return { default: ({ href, children, ...rest }: { href: string; children: unknown }) => createElement("a", { href, ...rest }, children as never) };
});
vi.mock("@/components/TabArchive", () => ({ ArchiveButton: () => null, ArchivedBar: () => null }));
vi.mock("@/components/ExportButton", () => ({ ExportButton: () => null }));
vi.mock("@/components/resume/CallbackJob", () => ({ CallbackJob: () => null }));
let choices: OpportunityChoice[] | null | "failed" = [];
vi.mock("@/lib/interviews/useOpportunityChoices", () => ({ useOpportunityChoices: (enabled = true) => (enabled ? choices : null) }));
const toasts: { text: string; action?: { run: () => void } }[] = [];
const reverted: unknown[][] = [];
vi.mock("@/lib/undo", async (orig) => ({
  ...(await orig<typeof import("@/lib/undo")>()),
  showToast: (t: { text: string; action?: { run: () => void } }) => toasts.push(t),
  revertAll: async (...a: unknown[]) => void reverted.push(a),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { NewDebriefEditor } = await import("@/components/interviews/NewDebriefEditor");
const { CallbacksScreen } = await import("@/components/CallbacksScreen");
const { default: CallbackThreadPage } = await import("@/app/tabs/callbacks/[id]/page");
const { needsDebrief } = await import("@/lib/interviews/needsDebrief");
const { newDebriefHref } = await import("@/lib/interviews/newDebriefHref");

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
const present = (q: Query) => {
  if (q.table === "interview_events") return { data: [], error: null };
  if (q.table === "interview_event_changes") return { data: [], error: null };
  return base(q);
};
const saved = (row: unknown, actionId: string, extra: Record<string, unknown> = {}) => ({ data: { status: "saved", row, action_id: actionId, ...extra }, error: null });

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
  back.mockClear();
  localStorage.clear();
  userId = "u1";
  choices = [];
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
const editor = (job: { record: string; org: string } | null = null) => createElement(NewDebriefEditor, { job, from: "/tabs/callbacks" });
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
const field = <T extends Element>(label: string) => {
  const l = [...document.querySelectorAll(".editor label.field")].find((x) => x.querySelector(".label")?.textContent === label);
  return (l?.querySelector("input, select, textarea") ?? null) as T | null;
};
const notes = () => document.querySelector<HTMLTextAreaElement>(".editor textarea")!;
const labels = () => [...document.querySelectorAll(".editor label.field .label")].map((l) => l.textContent);

describe("a new debrief from Callbacks", () => {
  it("opens on the notes; Done makes one callback with the text as typed, opens it, and one Undo removes it", async () => {
    tables = missing;
    await render(editor());
    // Without the events migration there's no job to link: organization, kind and date only.
    expect(labels()).toEqual(["Organization", "Kind", "Date"]);
    expect(document.activeElement).toBe(notes());
    expect(field<HTMLSelectElement>("Kind")!.value).toBe("Interview");
    expect(field<HTMLInputElement>("Date")!.value).toBe("2026-12-23");
    // Tab order: organization, kind, date, then the notes.
    const order = [...document.querySelectorAll(".editor-fields input, .editor-fields select, .editor textarea")];
    expect(order).toEqual([field("Organization"), field("Kind"), field("Date"), notes()]);

    rpcAnswer = (fn) => (fn === "log_callback" ? saved({ id: "cb-new" }, "a1", { has_application: false }) : { data: null, error: null });
    await setValue(field<HTMLInputElement>("Organization")!, "  Riverside Bakery ");
    await setValue(notes(), "  Went well.\n\n- asked about shifts  ");
    await click(button("Done"));

    expect(writes().map((c) => c.fn)).toEqual(["log_callback"]);
    expect(writes()[0].args).toEqual({
      p_date: "2026-12-23", p_company: "Riverside Bakery", p_kind: "Interview", p_score: null, p_outcome: null,
      p_debrief: "  Went well.\n\n- asked about shifts  ",
    });
    expect(replace).toHaveBeenCalledWith("/tabs/callbacks/cb-new");
    expect(push).not.toHaveBeenCalled();
    expect(toasts.at(-1)!.text).toBe("Saved: Interview, Riverside Bakery");
    rpcAnswer = () => ({ data: { status: "undone" }, error: null });
    await act(async () => toasts.at(-1)!.action!.run());
    expect(calls.at(-1)).toEqual({ fn: "undo_action", args: { p_action_id: "a1" } });
    // Saved: the draft is gone, so the next Add debrief starts blank.
    expect(Object.keys(localStorage)).toEqual([]);
  });

  it("with an empty organization says so in one line and keeps the text, saving nothing", async () => {
    tables = missing;
    await render(editor());
    await setValue(notes(), "Panel of three.");
    await click(button("Done"));
    expect(calls.filter((c) => c.fn === "log_callback")).toEqual([]);
    expect(document.querySelector('[role="alert"]')!.textContent).toBe("Add the organization, then Done again. Your notes are kept.");
    expect(notes().value).toBe("Panel of three.");
    expect(replace).not.toHaveBeenCalled();
  });

  it("keeps the text when the save fails", async () => {
    tables = missing;
    rpcAnswer = () => ({ data: null, error: { code: "08006" } });
    await render(editor());
    await setValue(field<HTMLInputElement>("Organization")!, "Acme");
    await setValue(notes(), "Notes");
    await click(button("Done"));
    expect(document.querySelector('[role="alert"]')!.textContent).toBe("Couldn’t save. Try again. Your notes are kept.");
    expect(notes().value).toBe("Notes");
    expect(replace).not.toHaveBeenCalled();
    await unmount();
    await render(editor());
    expect(notes().value).toBe("Notes");
  });

  it("restores the draft after leaving mid-way, for this user only", async () => {
    tables = missing;
    await render(editor());
    await setValue(field<HTMLInputElement>("Organization")!, "City Library");
    await setValue(field<HTMLSelectElement>("Kind")!, "Recruiter screen");
    await setValue(field<HTMLInputElement>("Date")!, "2026-12-21");
    await setValue(notes(), "Half written\n");
    await click(button("Close (the draft is kept on this device)"));
    await unmount();

    await render(editor());
    expect(field<HTMLInputElement>("Organization")!.value).toBe("City Library");
    expect(field<HTMLSelectElement>("Kind")!.value).toBe("Recruiter screen");
    expect(field<HTMLInputElement>("Date")!.value).toBe("2026-12-21");
    expect(notes().value).toBe("Half written\n");
    // The cursor goes to the notes even with text in them.
    expect(document.activeElement).toBe(notes());
    await unmount();

    // A job page's draft is its own, and so is another account's on the same device.
    await render(editor({ record: "app1", org: "Acme" }));
    expect(notes().value).toBe("");
    expect(field<HTMLInputElement>("Organization")!.value).toBe("Acme");
    await unmount();
    userId = "u2";
    await render(editor());
    expect(notes().value).toBe("");
  });

  it("Done with no notes saves nothing and forgets the draft", async () => {
    tables = missing;
    await render(editor());
    await setValue(field<HTMLInputElement>("Organization")!, "Acme");
    await setValue(notes(), "x");
    await setValue(notes(), "  \n");
    await click(button("Done"));
    expect(calls.filter((c) => c.fn === "log_callback")).toEqual([]);
    expect(Object.keys(localStorage)).toEqual([]);
  });
});

describe("a new debrief from a job page", () => {
  const acme: OpportunityChoice = {
    id: "opp1", recordId: "app1", label: "Acme, Designer", name: "Acme · Designer", organization: "Acme", ids: ["opp1", "app1", "ta1"], href: "/tabs/applications/app1",
  };

  it("has the job picked and the organization filled in, and links it in the same Undo", async () => {
    tables = present;
    choices = [acme];
    rpcAnswer = (fn) =>
      fn === "interview_event_opportunities" ? { data: [], error: null }
      : fn === "log_callback" ? saved({ id: "cb-new" }, "a1", { has_application: true })
      : fn === "link_interview_event" ? saved({}, "a2")
      : { data: null, error: null };
    // Opened from the to-apply id: the picker still finds the job by any of its ids.
    await render(editor({ record: "ta1", org: "Acme" }));
    expect(labels()).toEqual(["Organization", "Job (optional)", "Kind", "Date"]);
    expect(field<HTMLInputElement>("Organization")!.value).toBe("Acme");
    expect(field<HTMLSelectElement>("Job (optional)")!.value).toBe("opp1");
    await setValue(notes(), "Portfolio walk-through.");
    await click(button("Done"));
    expect(writes().map((c) => [c.fn, c.args.p_company ?? c.args.p_record_id])).toEqual([
      ["log_callback", "Acme"], ["link_interview_event", "app1"],
    ]);
    expect(replace).toHaveBeenCalledWith("/tabs/callbacks/cb-new");
    await act(async () => toasts.at(-1)!.action!.run());
    expect(reverted.at(-1)!.slice(0, 2)).toEqual([["a2", "a1"], "a2"]);
  });

  it("without the events migration, links by organization only (no job picker, no link call)", async () => {
    tables = missing;
    choices = [acme];
    rpcAnswer = (fn) => (fn === "log_callback" ? saved({ id: "cb-new" }, "a1", { has_application: true }) : { data: null, error: null });
    await render(editor({ record: "app1", org: "Acme" }));
    expect(labels()).toEqual(["Organization", "Kind", "Date"]);
    await setValue(notes(), "Short call.");
    await click(button("Done"));
    expect(writes().map((c) => c.fn)).toEqual(["log_callback"]);
    expect(writes()[0].args.p_company).toBe("Acme");
  });

  it("builds the link with the job, its organization and the page to go back to", () => {
    expect(newDebriefHref()).toBe("/tabs/callbacks/debrief");
    expect(newDebriefHref({ record: "app1", org: "Bread & Co", from: "/tabs/applications/app1" }))
      .toBe("/tabs/callbacks/debrief?job=app1&org=Bread+%26+Co&from=%2Ftabs%2Fapplications%2Fapp1");
  });
});

describe("Add debrief for an event that already exists", () => {
  it("rows without a debrief that are behind the user link straight to that event's editor, without opening the row", async () => {
    tables = missing;
    await render(createElement(CallbacksScreen));
    const quick = [...document.querySelectorAll("a")].find((a) => a.classList.contains("fab-debrief"))!;
    expect(quick.textContent).toBe("Add debrief");
    expect(quick.getAttribute("href")).toBe("/tabs/callbacks/debrief");
    const rowLinks = [...document.querySelectorAll("a.add-debrief")].map((a) => a.getAttribute("href"));
    // Harbor School (past, none); not Old Co (written) nor Northwind (ahead).
    expect(rowLinks).toEqual(["/tabs/callbacks/cb-passed?debrief=1"]);
    await click(document.querySelector("a.add-debrief")!);
    expect(push).not.toHaveBeenCalled();
    expect(calls.filter((c) => c.fn === "log_callback")).toEqual([]);
  });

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

  it("offers it on held or past events with nothing written, never on canceled or still-ahead ones", () => {
    expect(needsDebrief({ debrief: "", status: "scheduled" }, false)).toBe(true);
    expect(needsDebrief({ debrief: "", status: "completed" }, true)).toBe(true);
    expect(needsDebrief({ debrief: "", status: "scheduled" }, true)).toBe(false);
    expect(needsDebrief({ debrief: "", status: "canceled" }, false)).toBe(false);
    expect(needsDebrief({ debrief: " \n", status: "completed" }, false)).toBe(true);
    expect(needsDebrief({ debrief: "Notes" }, false)).toBe(false);
    expect(needsDebrief({ debrief: "" }, false)).toBe(true);
  });
});
