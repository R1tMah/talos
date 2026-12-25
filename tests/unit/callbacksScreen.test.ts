// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

// A stand-in database: reads resolve by table, every rpc is recorded with its args.
type Query = { table: string; filters: Record<string, unknown> };
let tables: (q: Query) => { data: unknown; error: unknown; count?: number } = () => ({ data: [], error: null });
let rpcAnswer: (fn: string, args: Record<string, unknown>) => { data: unknown; error: unknown } = () => ({ data: null, error: null });
const calls: { fn: string; args: Record<string, unknown> }[] = [];
const query = (table: string) => {
  const q: Query = { table, filters: {} };
  const b: Record<string, unknown> = {};
  for (const m of ["select", "order", "limit", "gte", "lte", "in", "not", "gt", "or"]) b[m] = () => b;
  b.is = (k: string, v: unknown) => ((q.filters[`${k} is`] = v), b);
  b.eq = (k: string, v: unknown) => ((q.filters[k] = v), b);
  b.maybeSingle = b.single = () => b;
  b.then = (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) => Promise.resolve(tables(q)).then(ok, bad);
  return b;
};
const client = {
  from: query,
  rpc: async (fn: string, args: Record<string, unknown> = {}) => (calls.push({ fn, args }), rpcAnswer(fn, args)),
};
vi.mock("@/utils/supabase/client", () => ({ createClient: () => client }));
const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace() {} }), useParams: () => ({ id: "cb-up" }) }));
vi.mock("next/link", async () => {
  const { createElement } = await import("react");
  return { default: ({ href, children, ...rest }: { href: string; children: unknown }) => createElement("a", { href, ...rest }, children as never) };
});
vi.mock("@/components/TabArchive", () => ({ ArchiveButton: () => null, ArchivedBar: () => null }));
vi.mock("@/components/ExportButton", () => ({ ExportButton: () => null }));
const toasts: { text: string; action?: { run: () => void } }[] = [];
const reverted: unknown[][] = [];
vi.mock("@/lib/undo", async (orig) => ({
  ...(await orig<typeof import("@/lib/undo")>()),
  showToast: (t: { text: string; action?: { run: () => void } }) => toasts.push(t),
  revertAll: async (...a: unknown[]) => void reverted.push(a),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { CallbacksScreen } = await import("@/components/CallbacksScreen");
const { EventPanel } = await import("@/components/interviews/EventPanel");

// Christmas Eve 2026, 15:00 UTC: 09:00 in Chicago, the user's zone.
const NOW = new Date("2026-12-24T15:00:00Z");

const cb = (id: string, o: Record<string, unknown>) => ({
  id, company: "Acme", kind: "Interview", logical_date: "2026-12-10", application_id: null, score: null, outcome: null, debrief: null,
  created_at: "2026-12-01T00:00:00Z", deleted_at: null, user_id: "u", ...o,
});
const ev = (callback_id: string, o: Record<string, unknown>) => ({
  id: `e-${callback_id}`, callback_id, status: "scheduled", starts_at: null, time_zone: null, duration_minutes: null, round_label: null,
  meeting_details: null, contact_details: null, prep_notes: null, reminder_id: null, opportunity_id: null, user_id: "u",
  created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z", deleted_at: null, ...o,
});
const CALLBACKS = [
  cb("cb-up", { company: "Northwind Clinic", logical_date: "2027-01-05" }),
  cb("cb-canceled", { company: "City Library", kind: "Assessment", logical_date: "2026-12-28" }),
  cb("cb-passed", { company: "Harbor School", logical_date: "2026-12-20" }),
  cb("cb-old", { company: "Old Co", kind: "OA", logical_date: "2026-11-02", outcome: "Advanced", score: "508/600" }),
  cb("cb-undated", { company: "Imported Co", kind: "OA", logical_date: null }),
];
const EVENTS = [
  ev("cb-up", { starts_at: "2027-01-05T15:00:00Z", time_zone: "America/New_York", round_label: "Round 2" }),
  ev("cb-canceled", { status: "canceled" }),
  ev("cb-passed", {}),
];
const base = (q: Query) => {
  if (q.table === "callbacks") return { data: CALLBACKS, error: null };
  if (q.table === "callback_counts") return { data: [{ kind: "OA", n: 2 }, { kind: "Interview", n: 3 }], error: null };
  if (q.table === "settings") return { data: { timezone: "America/Chicago" }, error: null };
  if (q.table === "leetcode_log" || q.table === "notes") return { data: null, error: null, count: 0 };
  return { data: [], error: null };
};
const missing = (q: Query) => (q.table.startsWith("interview_event") || q.table.startsWith("prep_") ? { data: null, error: { code: "PGRST205" } } : base(q));
const present = (q: Query) => {
  if (q.table === "interview_events") return { data: EVENTS, error: null };
  if (q.table === "interview_event_changes" || q.table.startsWith("prep_")) return { data: [], error: null };
  if (q.table === "opportunities_v1") return { data: [], error: null };
  return base(q);
};

let container: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  calls.length = 0;
  push.mockClear();
  toasts.length = 0;
  reverted.length = 0;
  rpcAnswer = (fn) => (fn === "interview_event_opportunities" ? { data: [], error: null } : { data: null, error: null });
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.useRealTimers();
});

const settle = () => act(async () => new Promise((r) => setTimeout(r, 0)));
async function render(el: ReturnType<typeof createElement>) {
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
  await act(async () => root.render(el));
  for (let i = 0; i < 4; i++) await settle();
}
const button = (label: string, scope: ParentNode = document.body) =>
  [...scope.querySelectorAll("button")].find((b) => b.textContent?.trim() === label || b.getAttribute("aria-label") === label);
const click = async (el: Element | undefined) => {
  if (!el) throw new Error("no such button");
  await act(async () => (el as HTMLElement).click());
  await settle();
};
const setValue = async (el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")!.set!.call(el, value);
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  });
};
const field = <T extends Element>(label: string) => {
  const l = [...document.querySelectorAll(".sheet label.field")].find((x) => x.querySelector(".label")?.textContent === label);
  if (!l) throw new Error(`no field ${label}`);
  return l.querySelector("input, select, textarea") as unknown as T;
};
const submit = async () => {
  await act(async () => document.querySelector<HTMLFormElement>(".sheet form")!.requestSubmit());
  for (let i = 0; i < 4; i++) await settle();
};

it("without the events migration: the list it always was, and the add sheet only logs", async () => {
  tables = missing;
  await render(createElement(CallbacksScreen));
  const text = container.textContent!;
  expect(text).not.toContain("Upcoming");
  expect(text).toContain("Old Co");
  expect(text).toContain("Advanced");
  expect([...container.querySelectorAll(".strip .label")].map((l) => l.textContent)).toEqual(["Interviews", "OAs"]);

  await click(button("Add"));
  expect(button("Upcoming")).toBeUndefined();
  expect(document.querySelector(".sheet h2")!.textContent).toBe("Log an event");
  // The kinds start with the neutral defaults; this user's own 'OA' is still offered.
  const kinds = [...field<HTMLSelectElement>("Kind").options].map((o) => o.textContent);
  expect(kinds.slice(0, 5)).toEqual(["Recruiter screen", "Assessment", "Interview", "Follow-up", "OA"]);
  expect(document.querySelector(".sheet input[type=time]")).toBeNull();

  rpcAnswer = (fn) => (fn === "log_callback" ? { data: { status: "saved", row: { id: "new" }, action_id: "a1", has_application: true }, error: null } : { data: null, error: null });
  await setValue(field("Organization"), "Riverside Bakery");
  await setValue(field("Score"), " 4/5 ");
  // The debrief is written full screen (Add debrief), not in a box here.
  expect([...document.querySelectorAll(".sheet textarea")]).toEqual([]);
  await submit();
  const log = calls.find((c) => c.fn === "log_callback")!;
  expect(log.args).toEqual({ p_date: "2026-12-24", p_company: "Riverside Bakery", p_kind: "Interview", p_score: "4/5", p_outcome: null, p_debrief: null });
  expect(toasts.at(-1)!.text).toBe("Saved: Interview, Riverside Bakery");
  // Save stays in the list.
  expect(push).not.toHaveBeenCalled();
  expect(document.querySelector(".sheet")).toBeNull();
});

it("Add debrief saves the event once, exactly as Save does, then opens that callback's debrief editor", async () => {
  tables = missing;
  rpcAnswer = (fn) => (fn === "log_callback" ? { data: { status: "saved", row: { id: "cb-new" }, action_id: "a1", has_application: true }, error: null } : { data: null, error: null });
  await render(createElement(CallbacksScreen));
  await click(button("Add"));
  // Nothing required missing is written: no organization yet.
  await click(button("Add debrief", document.querySelector(".sheet")!));
  expect(calls.filter((c) => c.fn === "log_callback")).toEqual([]);
  expect(push).not.toHaveBeenCalled();
  expect(document.querySelector('.sheet [role="alert"]')!.textContent).toBe("Organization is required.");

  await setValue(field("Organization"), "Riverside Bakery");
  await setValue(field("Score"), " 4/5 ");
  await setValue(field("Outcome"), "Advanced");
  await click(button("Add debrief", document.querySelector(".sheet")!));
  for (let i = 0; i < 4; i++) await settle();
  const logs = calls.filter((c) => c.fn === "log_callback");
  expect(logs.map((c) => c.args)).toEqual([{ p_date: "2026-12-24", p_company: "Riverside Bakery", p_kind: "Interview", p_score: "4/5", p_outcome: "Advanced", p_debrief: null }]);
  expect(toasts.at(-1)!.text).toBe("Saved: Interview, Riverside Bakery");
  expect(push.mock.calls).toEqual([["/tabs/callbacks/cb-new?debrief=1"]]);
  expect(document.querySelector(".sheet")).toBeNull();
});

it("from a job: Add debrief links it in the same Undo and opens the new callback, not the link's row; Upcoming has none", async () => {
  tables = present;
  rpcAnswer = (fn) =>
    fn === "interview_event_opportunities" ? { data: [], error: null }
    : fn === "log_callback" ? { data: { status: "saved", row: { id: "cb-new" }, action_id: "a1", has_application: true }, error: null }
    : fn === "link_interview_event" ? { data: { status: "saved", row: { id: "ev-9", callback_id: "cb-new" }, action_id: "a2" }, error: null }
    : { data: null, error: null };
  const { ScheduleEventSheet } = await import("@/components/interviews/ScheduleEventSheet");
  await render(createElement(ScheduleEventSheet, {
    kinds: ["Interview"], userZone: "America/Chicago", today: "2026-12-24", canSchedule: true,
    job: { recordId: "app1", organization: "Acme" }, onClose() {},
  }));
  expect(button("Add debrief", document.querySelector(".sheet")!)).toBeUndefined();
  await click(button("Already happened"));
  await click(button("Add debrief", document.querySelector(".sheet")!));
  for (let i = 0; i < 4; i++) await settle();
  expect(calls.filter((c) => c.fn !== "interview_event_opportunities").map((c) => [c.fn, c.args.p_company ?? c.args.p_record_id])).toEqual([
    ["log_callback", "Acme"], ["link_interview_event", "app1"],
  ]);
  expect(push.mock.calls).toEqual([["/tabs/callbacks/cb-new?debrief=1"]]);
  await act(async () => toasts.at(-1)!.action!.run());
  expect(reverted.at(-1)!.slice(0, 2)).toEqual([["a2", "a1"], "a2"]);
});

it("with events: upcoming above past, statuses in words, times in the event's zone and the user's", async () => {
  tables = present;
  await render(createElement(CallbacksScreen));
  const titles = [...container.querySelectorAll(".section-title, h2, h3")].map((h) => h.textContent);
  expect(titles.filter((t) => t === "Upcoming" || t === "Past")).toEqual(["Upcoming", "Past"]);
  const tables_ = container.querySelectorAll(".table");
  const rows = (i: number) => [...tables_[i].querySelectorAll(".swipe")].map((r) => r.textContent!);
  const upcoming = rows(0);
  expect(upcoming[0]).toContain("City Library");
  expect(upcoming[0]).toContain("Canceled");
  expect(upcoming[1]).toContain("Northwind Clinic");
  expect(upcoming[1]).toContain("Interview · Round 2 · Tue, Jan 5, 10:00 EST · 09:00 CST yours");
  expect(upcoming[1]).toContain("Scheduled");
  const past = rows(1);
  expect(past.map((r) => r.match(/Harbor School|Old Co|Imported Co/)?.[0])).toEqual(["Harbor School", "Old Co", "Imported Co"]);
  expect(past[0]).toContain("Time passed, not marked");
  expect(past[1]).toContain("Advanced");
  // The period summary replaces the per-kind strip, which counted canceled events.
  expect(container.querySelector(".strip")).toBeNull();
  expect(container.textContent).toContain("Held and canceled");
});

it("schedules with a time in another zone and a reminder, undone as one", async () => {
  tables = present;
  rpcAnswer = (fn) =>
    fn === "interview_event_opportunities" ? { data: [], error: null }
    : fn === "schedule_interview_event" ? { data: { status: "saved", row: { callback_id: "cb-new" }, action_id: "a3", action_ids: ["a1", "a2", "a3"] }, error: null }
    : fn === "set_interview_event_reminder" ? { data: { status: "saved", row: {}, action_id: "a5", action_ids: ["a4", "a5"] }, error: null }
    : { data: null, error: null };
  await render(createElement(CallbacksScreen));
  await click(button("Add"));
  expect(document.querySelector(".sheet h2")!.textContent).toBe("Schedule an event");
  await setValue(field("Organization"), "Lakeside Studio");
  await setValue(field("Date"), "2027-01-12");
  await setValue(field("Time (optional)"), "14:30");
  expect(field<HTMLSelectElement>("Time zone").value).toBe("America/Chicago");
  await setValue(field("Time zone"), "Europe/London");
  await setValue(field("Length (minutes)"), "45");
  await setValue(field("Where or how to join"), "  Room 4\n");
  await click(button("Reminder on the day"));
  await submit();

  const sched = calls.find((c) => c.fn === "schedule_interview_event")!;
  expect(sched.args).toEqual({
    p_company: "Lakeside Studio", p_kind: "Interview", p_date: "2027-01-12", p_time: "14:30", p_time_zone: "Europe/London",
    p_duration_minutes: 45, p_round_label: null, p_meeting_details: "  Room 4\n", p_contact_details: null, p_prep_notes: null, p_record_id: null,
  });
  expect(calls.find((c) => c.fn === "set_interview_event_reminder")!.args).toEqual({ p_callback_id: "cb-new", p_body: "Interview, Lakeside Studio" });
  expect(toasts).toHaveLength(1);
  toasts[0].action!.run();
  expect(reverted[0][0]).toEqual(["a5", "a4", "a3", "a2", "a1"]);
  expect(document.querySelector(".sheet")).toBeNull();
});

it("shows the function's sentence and keeps the sheet when scheduling is refused", async () => {
  tables = present;
  rpcAnswer = (fn) =>
    fn === "interview_event_opportunities" ? { data: [], error: null }
    : fn === "schedule_interview_event" ? { data: { status: "invalid", detail: "That time zone isn't one Postgres knows." }, error: null }
    : { data: null, error: null };
  await render(createElement(CallbacksScreen));
  await click(button("Add"));
  await setValue(field("Organization"), "Lakeside Studio");
  await setValue(field("Time (optional)"), "09:00");
  await submit();
  expect(document.querySelector(".sheet [role=alert]")!.textContent).toBe("That time zone isn't one Postgres knows.");
  expect(toasts).toHaveLength(0);
});

const eventOf = (o: Record<string, unknown>) => ({
  callbackId: "cb-up", eventId: "e1", company: "Northwind Clinic", kind: "Interview", stage: "interview" as const, date: "2027-01-05",
  startsAt: "2027-01-05T15:00:00Z", timeZone: "America/New_York", durationMinutes: null, status: "scheduled" as const, statusSaved: true,
  roundLabel: null, meetingDetails: null, contactDetails: null, prepNotes: null, reminderId: null, opportunityId: null, score: null,
  outcome: null, debrief: "", createdAt: "2026-12-01T00:00:00Z", history: [], ...o,
});

it("event panel: a scheduled event offers reschedule, held and cancel; cancel sends the note verbatim", async () => {
  tables = present;
  rpcAnswer = (fn) => (fn === "set_interview_event_status" ? { data: { status: "saved", row: {}, action_id: "a9", action_ids: ["a8", "a9"] }, error: null } : { data: null, error: null });
  await render(createElement(EventPanel, { event: eventOf({}), userZone: "America/Chicago", today: "2026-12-24" }));
  expect(container.textContent).toContain("Tue, Jan 5, 10:00 EST");
  expect(container.textContent).toContain("09:00 CST your time");
  expect(button("Reschedule", container)).toBeDefined();
  expect(button("Mark held", container)).toBeDefined();
  await click(button("Cancel", container));
  await setValue(field("Note (optional)"), " They filled the role ");
  await submit();
  expect(calls.find((c) => c.fn === "set_interview_event_status")!.args).toEqual({ p_callback_id: "cb-up", p_status: "canceled", p_note: " They filled the role " });
  expect(toasts.at(-1)!.text).toBe("Saved: Interview, Northwind Clinic canceled");
});

it("event panel: a held event can't be canceled or moved; a canceled one can be rebooked; history reads oldest first", async () => {
  tables = present;
  await render(createElement(EventPanel, { event: eventOf({ status: "completed" }), userZone: "America/Chicago", today: "2026-12-24" }));
  expect(button("Cancel", container)).toBeUndefined();
  expect(button("Reschedule", container)).toBeUndefined();
  expect(button("Rebook", container)).toBeUndefined();
  await act(async () => root.unmount());
  container.remove();

  const history = [
    { id: "h2", change: "canceled", fromDate: null, fromStartsAt: null, fromTimeZone: null, toDate: null, toStartsAt: null, toTimeZone: null, note: "Snow day", createdAt: "2026-12-03T00:00:00Z" },
    { id: "h1", change: "scheduled", fromDate: null, fromStartsAt: null, fromTimeZone: null, toDate: "2027-01-05", toStartsAt: "2027-01-05T15:00:00Z", toTimeZone: "America/New_York", note: null, createdAt: "2026-12-02T00:00:00Z" },
  ];
  await render(createElement(EventPanel, { event: eventOf({ status: "canceled", history }), userZone: "America/Chicago", today: "2026-12-24" }));
  expect(button("Rebook", container)).toBeDefined();
  expect(button("Mark held", container)).toBeUndefined();
  const lines = [...container.querySelectorAll("ol li")].map((li) => li.textContent!);
  expect(lines[0]).toMatch(/^Scheduled for Tue, Jan 5, 10:00 EST/);
  expect(lines[1]).toMatch(/^Canceled/);
  expect(lines[1]).toContain("Snow day");
});

it("earlier recruiting cycles: each in a closed fold below the lists, and offered as a period in the summary", async () => {
  const earlier = [
    cb("cb-june30", { company: "Spring Co", logical_date: "2026-06-30", outcome: "Offer" }),
    cb("cb-oct", { company: "Autumn Co", kind: "OA", logical_date: "2025-10-01" }),
    cb("cb-2425", { company: "Older Co", logical_date: "2025-03-03" }),
    cb("cb-july1", { company: "Summer Co", logical_date: "2026-07-01" }),
  ];
  tables = (q) => (q.table === "callbacks" ? { data: [...CALLBACKS, ...earlier], error: null } : present(q));
  await render(createElement(CallbacksScreen));

  const folds = [...container.querySelectorAll<HTMLDetailsElement>("details.fold")].filter((d) => d.getAttribute("aria-label")?.endsWith("callbacks"));
  expect(folds.map((d) => [d.querySelector(".fold-title")!.textContent, d.querySelector(".fold-summary")!.textContent, d.open]))
    .toEqual([["2025–26", "2 callbacks", false], ["2024–25", "1 callback", false]]);
  // Inside: that cycle's rows, latest first, drawn like Past and opening the callback.
  const inFold = [...folds[0].querySelectorAll(".swipe")].map((r) => r.textContent!);
  expect(inFold.map((r) => r.match(/Spring Co|Autumn Co/)?.[0])).toEqual(["Spring Co", "Autumn Co"]);
  expect(inFold[0]).toContain("Offer");
  await click(folds[0].querySelector(".swipe .tr") ?? undefined);
  expect(push.mock.calls.at(-1)).toEqual(["/tabs/callbacks/cb-june30"]);

  // The main lists keep this cycle (July 1 on) and the undated one, and nothing earlier.
  const lists = [...container.querySelectorAll(".table")].filter((t) => !t.closest("details"));
  const main = lists.map((t) => t.textContent).join(" ");
  expect(main).toContain("Summer Co");
  expect(main).toContain("Imported Co");
  for (const name of ["Spring Co", "Autumn Co", "Older Co"]) expect(main).not.toContain(name);

  // The summary offers this cycle and each earlier one; 2025–26 counts its own two events.
  const summary = container.querySelector('details[aria-label="Events in a period"]')!;
  const words = [...summary.querySelectorAll(".seg button")].map((b) => b.textContent);
  expect(words).toEqual(["This week", "This month", "This cycle", "2025–26", "2024–25", "Pick dates"]);
  await click(button("2025–26", summary));
  for (let i = 0; i < 4; i++) await settle();
  expect(summary.textContent).toContain("Jul 1, 2025 – Jun 30, 2026");
  expect(summary.querySelector(".fold-summary")!.textContent).toBe("2025–26 · Assessments: 1 · Interviews: 1 · Offers now: 0");
});

it("a failed load says what failed in plain words and offers Retry, which loads the list", async () => {
  tables = (q) => (q.table === "callbacks" ? { data: null, error: { code: "XX000", message: "down" } } : missing(q));
  await render(createElement(CallbacksScreen));
  expect(container.querySelector('[role="alert"]')!.textContent).toContain("Couldn’t load Callbacks.");
  tables = missing;
  await click(button("Retry"));
  expect(container.textContent).toContain("Old Co");
});
