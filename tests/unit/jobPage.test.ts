// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

// A stand-in database: each query records its table and filters, and resolves to what `answer` gives.
type Query = { table: string; filters: Record<string, unknown>; single: boolean };
let answer: (q: Query) => { data: unknown; error: unknown } = () => ({ data: [], error: null });
// get_opportunity_details (9b-capture's migration): absent unless a test says otherwise.
let details: () => { data: unknown; error: unknown } = () => ({ data: null, error: { code: "PGRST202" } });
const query = (table: string) => {
  const q: Query = { table, filters: {}, single: false };
  const b: Record<string, unknown> = {};
  for (const m of ["select", "order", "limit", "gte", "lte", "in", "not", "gt", "or"]) b[m] = () => b;
  b.is = (k: string, v: unknown) => ((q.filters[`${k} is`] = v), b);
  b.eq = (k: string, v: unknown) => ((q.filters[k] = v), b);
  b.maybeSingle = b.single = () => ((q.single = true), b);
  b.then = (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) => Promise.resolve(answer(q)).then(ok, bad);
  return b;
};
// The 9E events functions: absent unless a test says otherwise.
let rpcs: Record<string, () => { data: unknown; error: unknown }> = {};
const client = {
  from: query,
  rpc: async (fn: string) =>
    rpcs[fn] ? rpcs[fn]()
    : fn === "interview_event_opportunities" ? { data: null, error: { code: "PGRST202" } }
    : fn === "get_opportunity_details" ? details()
    : ["list_resume_files", "list_job_attachments", "list_opportunity_documents", "list_opportunity_contacts"].includes(fn) ? { data: [], error: null }
    : { data: null, error: null },
  auth: { getClaims: async () => ({ data: null }), getSession: async () => ({ data: { session: null } }) },
};
vi.mock("@/utils/supabase/client", () => ({ createClient: () => client }));
const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace, push() {} }) }));
vi.mock("next/link", async () => {
  const { createElement } = await import("react");
  return { default: ({ href, children, ...rest }: { href: string; children: unknown }) => createElement("a", { href, ...rest }, children as never) };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { JobPage } = await import("@/components/resume/JobPage");

const APP = {
  id: "app1", company: "Northwind Clinic", position: "Charge Nurse", status: "Interview 2", applied_date: "2026-12-02",
  resume_name: null, posting_url: "https://jobs.example.org/123", job_description: "Lead the night shift.", job_description_updated_at: null, reminder_id: null,
};
const STATUSES = [
  { id: "s1", name: "Applied", key: "applied", deleted_at: null },
  { id: "s2", name: "Interview", key: "interview", deleted_at: null },
  { id: "s3", name: "Interview 2", key: null, deleted_at: null },
  { id: "s4", name: "Rejected", key: "rejected", deleted_at: null },
];
const ACTIONS = [
  { created_at: "2026-12-02T15:00:00+00:00", tool: "manual", undone_at: null, before_status: null, after_status: "Applied" },
  { created_at: "2026-12-08T15:00:00+00:00", tool: "manual", undone_at: null, before_status: "Applied", after_status: "Interview" },
  { created_at: "2026-12-15T15:00:00+00:00", tool: "manual", undone_at: null, before_status: "Interview", after_status: "Interview 2" },
];

const db = (q: Query): { data: unknown; error: unknown } => {
  if (q.table === "applications") return { data: q.single ? APP : [APP], error: null };
  if (q.table === "application_statuses") return { data: STATUSES, error: null };
  // The 9A table isn't on the database yet: stages fall back to status keys.
  if (q.table === "application_status_stages") return { data: null, error: { code: "PGRST205" } };
  if (q.table === "application_reminders") return { data: q.single ? { noted_date: "2026-11-28", reminder_id: "rem1" } : [], error: null };
  if (q.table === "actions") return { data: q.filters.table_name === "applications" ? ACTIONS : [], error: null };
  if (q.table === "reminders") return { data: { id: "rem1", body: "Send references to Ana", due_date: "2026-12-29", surface_date: null, done_at: null, deleted_at: null }, error: null };
  if (q.table === "callbacks") return { data: [{ id: "cb1", logical_date: "2026-12-14", kind: "Interview", outcome: null }], error: null };
  if (q.table === "settings") return { data: { resume_prompt: null }, error: null };
  // 9E's preparation log isn't on the database yet: its section stays out of the page.
  if (q.table.startsWith("prep_")) return { data: null, error: { code: "PGRST205" } };
  // 9e-foundation's migration isn't on the database yet.
  if (q.table.startsWith("interview_event")) return { data: null, error: { code: "PGRST205" } };
  return { data: [], error: null };
};

let cleanup: (() => Promise<void>) | null = null;
afterEach(async () => {
  await cleanup?.();
  cleanup = null;
  rpcs = {};
});

async function render(kind: "application" | "reminder" = "application", id = "app1") {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  await act(async () => root.render(createElement(JobPage, { kind, id })));
  await act(async () => new Promise((r) => setTimeout(r, 0)));
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
  return container;
}

it("reads top to bottom: where it stands, next action, events, history, then the posting and tools", async () => {
  answer = db;
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-20T12:00:00") });
  const page = await render();
  vi.useRealTimers();
  const sections = [...page.querySelectorAll("section[aria-label], details.fold > summary .fold-title")].map((e) => e.getAttribute("aria-label") ?? e.textContent);
  expect(sections.slice(0, 5)).toEqual(["Where it stands", "Next action", "Events", "Status history", "Job description"]);
  // An account with no base resume: the tools offer Copy as prompt and the optional builder, not Tailor resume.
  expect(sections.slice(-3)).toEqual(["Resume files", "Resume tools", "Copy as prompt"]);
  // Every section below the header is a fold, closed while nothing in it is due, each saying on its closed row what's inside.
  const folds = [...page.querySelectorAll("details.fold")] as HTMLDetailsElement[];
  expect(folds.map((d) => [d.querySelector(".fold-title")?.textContent, d.open, d.querySelector(".fold-summary")?.textContent])).toEqual([
    ["Next action", false, "Send references to Ana · Due Dec 29"],
    ["Events", false, "Interview · Dec 14"],
    ["Status history", false, "Applied Dec 2 · 2 changes"],
    ["Job description", false, "Lead the night shift."],
    ["Contacts", false, "None linked"],
    ["Documents", false, "None chosen"],
    ["Attachments", false, "None"],
    ["Resume files", false, "None saved"],
    ["Resume tools", false, "Build from sections, Copy as prompt"],
  ]);
  // No control inside a closed row: each section's buttons are in its body.
  expect(page.querySelectorAll("summary button, summary a, summary input")).toHaveLength(0);
  const body = (label: string) => [...page.querySelectorAll(`details[aria-label="${label}"] > .fold-body :is(button, a)`)].map((b) => b.textContent!.trim());
  expect(body("Next action")).toEqual(["Change", "Done"]);
  expect(body("Job description")).toEqual(["Lead the night shift.", "Edit"]);
  expect(body("Contacts")).toEqual(["Add contact"]);
  expect(body("Documents")).toEqual(["Add document"]);
  expect(body("Attachments")).toEqual(["Note or link", "Add file"]);

  const text = page.textContent!;
  // The user's own status as typed; a custom status with no stage yet says so plainly.
  expect(text).toContain("Interview 2");
  expect(text).toContain("Unclassified · no stage set for this status");
  expect(text).toContain("Saved on Nov 28, 2026 · Applied on Dec 2, 2026");
  expect(text).toContain("Send references to Ana");
  expect(text).toContain("Due Dec 29, 2026");
  expect(page.querySelector('a[href="/tabs/callbacks/cb1"]')).not.toBeNull();
  const history = [...page.querySelectorAll('details[aria-label="Status history"] li')].map((li) => li.textContent);
  expect(history).toEqual(["Nov 28, 2026Saved", "Dec 2, 2026Applied", "Dec 8, 2026Applied → Interview", "Dec 15, 2026Interview → Interview 2"]);
  // Tailor resume is tucked away, not the primary button.
  expect(page.querySelector(".btn-primary")?.textContent).toBe("Change status");
  expect(text).not.toMatch(/\bOA\b|LeetCode/);
});

it("a failed stage read offers Retry and hides the next action rather than inviting a second one", async () => {
  answer = (q) => (q.table === "application_status_stages" ? { data: null, error: { code: "500" } } : db(q));
  const page = await render();
  expect(page.textContent).toContain("Couldn’t load its stage and history.");
  expect(page.querySelector('details[aria-label="Next action"]')).toBeNull();
  expect([...page.querySelectorAll("button")].some((b) => b.textContent === "Retry")).toBe(true);
});

const header = (page: HTMLElement) => page.querySelector('section[aria-label="Where it stands"]')!.textContent!;

it("shows location and employment type when given, and nothing on a database without them", async () => {
  answer = db;
  details = () => ({ data: { location: "Springfield, IL", employment_type: "Part-time" }, error: null });
  expect(header(await render())).toContain("Springfield, IL · Part-time");
  await cleanup!();

  details = () => ({ data: { location: null, employment_type: "Internship" }, error: null });
  const one = header(await render());
  expect(one).toContain("Internship");
  expect(one).not.toContain(" · Internship");
  await cleanup!();

  details = () => ({ data: null, error: { code: "PGRST202" } });
  expect(header(await render())).not.toMatch(/location|Try again/i);
});

it("a failed location read offers a quiet retry that brings the values in", async () => {
  answer = db;
  details = () => ({ data: null, error: { code: "500" } });
  const page = await render();
  expect(header(page)).toContain("Couldn’t load location and employment type.");
  details = () => ({ data: { location: "Remote", employment_type: null }, error: null });
  const retry = [...page.querySelectorAll("button")].find((b) => b.textContent === "Try again")!;
  await act(async () => retry.click());
  await act(async () => new Promise((r) => setTimeout(r, 0)));
  expect(header(page)).toContain("Remote");
  expect(header(page)).not.toContain("Couldn’t load location");
});

it("deleting an application that began as a saved role says it goes back to Saved, as the list does", async () => {
  answer = db;
  const page = await render();
  const del = [...page.querySelectorAll("button")].find((b) => b.textContent === "Delete application")!;
  await act(async () => del.click());
  expect(document.body.querySelector(".sheet")!.textContent).toContain("Northwind Clinic · Charge Nurse goes back to Saved");
  await act(async () => [...document.body.querySelectorAll<HTMLButtonElement>(".sheet button")].find((b) => b.textContent === "Cancel")!.click());
});

it("an old to-apply link goes to its application, even after that saved role was removed", async () => {
  const toApply = (deleted_at: string | null, app: { deleted_at: string | null } | null) => (q: Query) =>
    q.table === "application_reminders" && q.filters.id === "ta1"
      ? deleted_at && "deleted_at is" in q.filters ? { data: null, error: null } : { data: { id: "ta1", company: "City Library", position: "Library Assistant", noted_date: "2026-12-01", deleted_at, application_id: app ? "app1" : null,
          posting_url: null, job_description: null, job_description_updated_at: null, applications: app }, error: null }
      : db(q);
  replace.mockClear();
  answer = toApply("2026-12-05T00:00:00Z", { deleted_at: null });
  await render("reminder", "ta1");
  expect(replace).toHaveBeenCalledWith("/tabs/applications/app1");
  await cleanup!();

  replace.mockClear();
  answer = toApply("2026-12-05T00:00:00Z", null);
  expect((await render("reminder", "ta1")).textContent).toContain("Not found");
  expect(replace).not.toHaveBeenCalled();
  await cleanup!();

  answer = toApply("2026-12-05T00:00:00Z", { deleted_at: "2026-12-06T00:00:00Z" });
  expect((await render("reminder", "ta1")).textContent).toContain("Not found");
});

it("with the preparation log, shows this job's entries after its events, and Log preparation", async () => {
  const at = "2026-12-10T12:00:00Z";
  const entry = (id: string, opp: string | null, notes: string | null) => ({
    id, logical_date: "2026-12-10", activity_type_id: "t1", duration_minutes: null, quantity: 1, unit: "piece", notes, resources: null,
    opportunity_id: opp, created_at: at, updated_at: at, deleted_at: null, user_id: "u",
  });
  answer = (q) =>
    q.table === "prep_activity_types" ? { data: [{ id: "t1", name: "Portfolio work", position: 1, archived_at: null, created_at: at, deleted_at: null }], error: null }
    : q.table === "prep_entries" ? { data: [entry("e1", "app1", "Care plan sample"), entry("e2", "elsewhere", "Not this job"), entry("e3", null, "No job")], error: null }
    : db(q);
  const page = await render();
  const sections = [...page.querySelectorAll("section[aria-label], details[aria-label]")].map((e) => e.getAttribute("aria-label"));
  expect(sections.slice(0, 5)).toEqual(["Where it stands", "Next action", "Events", "Preparation", "Status history"]);
  const prep = page.querySelector<HTMLDetailsElement>('details[aria-label="Preparation"]')!;
  expect([prep.open, prep.querySelector(".fold-summary")!.textContent]).toEqual([false, "1 session · last Dec 10"]);
  expect(prep.textContent).toContain("Portfolio work");
  expect(prep.textContent).toContain("1 piece");
  expect(prep.textContent).toContain("Care plan sample");
  expect(prep.textContent).not.toContain("Not this job");
  expect(prep.textContent).not.toContain("No job");
  expect([...prep.querySelectorAll("button")].map((b) => b.textContent)).toContain(" Log preparation");
});

const cbRow = (id: string, logical_date: string, kind: string) => ({
  id, logical_date, kind, company: "Northwind Clinic", application_id: "app1", outcome: null, score: null, debrief: null,
  created_at: "2026-12-01T00:00:00Z", deleted_at: null, user_id: "u",
});
const evRow = (callback_id: string, status: string, starts_at: string | null, time_zone: string | null, round_label: string | null = null) => ({
  id: `e-${callback_id}`, callback_id, status, starts_at, time_zone, round_label, user_id: "u", opportunity_id: "opp1", duration_minutes: null,
  meeting_details: null, contact_details: null, prep_notes: null, reminder_id: null, created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z", deleted_at: null,
});
const withEvents = (q: Query): { data: unknown; error: unknown } => {
  if (q.table === "callbacks") {
    return { data: [cbRow("cb3", "2027-01-08", "Interview"), cbRow("cb2", "2026-12-20", "Assessment"), cbRow("cb1", "2026-12-14", "Recruiter screen"), cbRow("other", "2026-12-15", "Interview")], error: null };
  }
  if (q.table === "interview_events") {
    return { data: [evRow("cb3", "scheduled", "2027-01-08T15:00:00Z", "America/New_York", "Final"), evRow("cb2", "canceled", null, null), evRow("cb1", "completed", null, null)], error: null };
  }
  if (q.table === "interview_event_changes") return { data: [], error: null };
  if (q.table === "settings") return { data: { resume_prompt: null, timezone: "America/Chicago" }, error: null };
  return db(q);
};

it("with events: lists the job's events in round order, canceled ones marked in place, times in both zones", async () => {
  answer = withEvents;
  rpcs = {
    opportunity_id: () => ({ data: "opp1", error: null }),
    interview_event_opportunities: () => ({ data: [
      { callback_id: "cb1", opportunity_id: "opp1" }, { callback_id: "cb2", opportunity_id: "opp1" },
      { callback_id: "cb3", opportunity_id: "opp1" }, { callback_id: "other", opportunity_id: "opp2" },
    ], error: null }),
  };
  const page = await render();
  const sections = [...page.querySelectorAll("section[aria-label], details[aria-label]")].map((e) => e.getAttribute("aria-label"));
  expect(sections.slice(0, 4)).toEqual(["Where it stands", "Next action", "Interviews and events", "Status history"]);
  const items = [...page.querySelectorAll('details[aria-label="Interviews and events"] li')];
  expect(items.map((li) => li.querySelector("a")!.getAttribute("href"))).toEqual(["/tabs/callbacks/cb1", "/tabs/callbacks/cb2", "/tabs/callbacks/cb3"]);
  expect(items[1].className).toMatch(/canceled/);
  expect(items[1].textContent).toContain("Canceled");
  expect(items[0].textContent).toContain("Held");
  expect(items[2].textContent).toContain("Interview · Final");
  expect(items[2].textContent).toContain("Fri, Jan 8, 10:00 EST · 09:00 CST yours");
  expect(items[2].textContent).toContain("Scheduled");
  expect([...page.querySelectorAll("button")].some((b) => b.textContent === "Schedule")).toBe(true);
});

it("a fold opens by itself only for what's due: an event within the week, a next action due today", async () => {
  const events = () => ({
    opportunity_id: () => ({ data: "opp1", error: null }),
    interview_event_opportunities: () => ({ data: [{ callback_id: "cb1", opportunity_id: "opp1" }, { callback_id: "cb3", opportunity_id: "opp1" }], error: null }),
  });
  const at = async (now: string) => {
    answer = withEvents;
    rpcs = events();
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(now) });
    const page = await render();
    vi.useRealTimers();
    const fold = (label: string) => {
      const d = page.querySelector<HTMLDetailsElement>(`details[aria-label="${label}"]`)!;
      return [d.open, d.querySelector(".fold-summary")!.textContent];
    };
    const got = { events: fold("Interviews and events"), next: fold("Next action"), history: fold("Status history") };
    await cleanup!();
    cleanup = null;
    return got;
  };
  // Two weeks out: closed, though the closed row names it.
  expect(await at("2026-12-24T12:00:00")).toEqual({
    events: [false, "Interview · Fri, Jan 8"], next: [false, "Send references to Ana · Due Dec 29"], history: [false, "Applied Dec 2 · 2 changes"],
  });
  // The next action's day: it opens; the interview is still ten days off.
  expect(await at("2026-12-29T12:00:00")).toEqual({
    events: [false, "Interview · Fri, Jan 8"], next: [true, "Send references to Ana · Due today"], history: [false, "Applied Dec 2 · 2 changes"],
  });
  // Five days before the interview: both open (the action is overdue by then); history never does.
  expect(await at("2027-01-03T12:00:00")).toEqual({
    events: [true, "Interview · Fri, Jan 8"], next: [true, "Send references to Ana · Overdue, Dec 29"], history: [false, "Applied Dec 2 · 2 changes"],
  });
  // After it: closed again, the row saying how the last one stands.
  expect((await at("2027-01-09T12:00:00")).events).toEqual([false, "Interview · Fri, Jan 8 · Time passed, not marked"]);
});

it("with events: a saved job has the section too, empty, with Schedule", async () => {
  answer = (q) =>
    q.table === "application_reminders" && q.filters.id === "ta9"
      ? { data: { id: "ta9", company: "City Library", position: "Library Assistant", noted_date: "2026-12-01", deleted_at: null, application_id: null,
          posting_url: null, job_description: null, job_description_updated_at: null, applications: null, reminder_id: null }, error: null }
      : withEvents(q);
  rpcs = { opportunity_id: () => ({ data: "ta9", error: null }), interview_event_opportunities: () => ({ data: [], error: null }) };
  const page = await render("reminder", "ta9");
  const section = page.querySelector<HTMLDetailsElement>('details[aria-label="Interviews and events"]')!;
  expect(section.open).toBe(false);
  expect(section.querySelector(".fold-summary")!.textContent).toBe("None yet");
  // Empty, the fold holds just its buttons.
  expect([...section.querySelectorAll(".fold-body :is(button, a, p, li)")].map((b) => b.textContent)).toEqual(["Schedule", "Add debrief"]);
});

it("without events, a saved job shows no events section", async () => {
  answer = (q) =>
    q.table === "application_reminders" && q.filters.id === "ta9"
      ? { data: { id: "ta9", company: "City Library", position: "Library Assistant", noted_date: "2026-12-01", deleted_at: null, application_id: null,
          posting_url: null, job_description: null, job_description_updated_at: null, applications: null, reminder_id: null }, error: null }
      : db(q);
  const page = await render("reminder", "ta9");
  expect(page.textContent).toContain("City Library");
  expect(page.querySelector('details[aria-label="Interviews and events"], details[aria-label="Events"]')).toBeNull();
});

// Both 9E migrations' tables present: neither builder's test had this (each stubbed the other's as missing).
const prepRows = (q: Query): { data: unknown; error: unknown } | null => {
  const at = "2026-12-10T12:00:00Z";
  if (q.table === "prep_activity_types") return { data: [{ id: "t1", name: "Interview practice", position: 1, archived_at: null, created_at: at, deleted_at: null }], error: null };
  if (q.table === "prep_entries") {
    return { data: [{ id: "p1", logical_date: "2026-12-10", activity_type_id: "t1", duration_minutes: 45, quantity: null, unit: null, notes: "Mock with Sam",
      resources: null, opportunity_id: "app1", created_at: at, updated_at: at, deleted_at: null, user_id: "u" }], error: null };
  }
  return null;
};

it("with events and the preparation log: both sections in order, and one write reloads each once", async () => {
  const reads: string[] = [];
  answer = (q) => (reads.push(q.table), prepRows(q) ?? withEvents(q));
  let opportunityReads = 0;
  rpcs = {
    opportunity_id: () => ({ data: "app1", error: null }),
    interview_event_opportunities: () => (opportunityReads++, { data: [{ callback_id: "cb1", opportunity_id: "app1" }, { callback_id: "other", opportunity_id: "opp2" }], error: null }),
  };
  const page = await render();
  const sections = [...page.querySelectorAll("section[aria-label], details[aria-label]")].map((e) => e.getAttribute("aria-label"));
  expect(sections.slice(0, 5)).toEqual(["Where it stands", "Next action", "Interviews and events", "Preparation", "Status history"]);
  expect(page.querySelector('details[aria-label="Events"]')).toBeNull();
  const events = page.querySelector('details[aria-label="Interviews and events"]')!;
  // A past event with no debrief: its row, and "Add debrief" beside it straight into that event's editor.
  expect([...events.querySelectorAll("li a")].map((a) => a.getAttribute("href"))).toEqual(["/tabs/callbacks/cb1", "/tabs/callbacks/cb1?debrief=1"]);
  const add = [...events.querySelectorAll("a")].find((a) => a.textContent === "Add debrief" && !a.closest("li"))!;
  expect(add.getAttribute("href")).toBe(`/tabs/callbacks/debrief?job=app1&org=Northwind+Clinic&from=${encodeURIComponent("/tabs/applications/app1")}`);
  const prep = page.querySelector('details[aria-label="Preparation"]')!;
  expect(prep.textContent).toContain("Interview practice");
  expect(prep.textContent).toContain("Mock with Sam");

  const count = (t: string) => reads.filter((r) => r === t).length;
  const before = { cb: count("callbacks"), ev: count("interview_events"), pe: count("prep_entries"), pt: count("prep_activity_types"), op: opportunityReads };
  const { dataChanged } = await import("@/lib/undo");
  await act(async () => dataChanged());
  await act(async () => new Promise((r) => setTimeout(r, 0)));
  expect({
    cb: count("callbacks") - before.cb, ev: count("interview_events") - before.ev,
    pe: count("prep_entries") - before.pe, pt: count("prep_activity_types") - before.pt, op: opportunityReads - before.op,
  }).toEqual({ cb: 1, ev: 1, pe: 1, pt: 1, op: 1 });
  expect(page.querySelector('details[aria-label="Preparation"]')!.textContent).toContain("Mock with Sam");
});

it("with both, a saved job shows both sections, and its entries and events stay with it once applied", async () => {
  const saved = (q: Query) =>
    q.table === "application_reminders" && q.filters.id === "ta9"
      ? { data: { id: "ta9", company: "City Library", position: "Library Assistant", noted_date: "2026-12-01", deleted_at: null, application_id: null,
          posting_url: null, job_description: null, job_description_updated_at: null, applications: null, reminder_id: null }, error: null }
      : null;
  const linkedTo = (opp: string) => (q: Query) => {
    const p = prepRows(q);
    if (q.table === "prep_entries") return { data: (p!.data as Record<string, unknown>[]).map((r) => ({ ...r, opportunity_id: opp })), error: null };
    return p ?? saved(q) ?? withEvents(q);
  };
  // Applying keeps the opportunity's id (contract §4): the saved row's id stays the job's id.
  answer = linkedTo("ta9");
  rpcs = { opportunity_id: () => ({ data: "ta9", error: null }), interview_event_opportunities: () => ({ data: [{ callback_id: "cb1", opportunity_id: "ta9" }], error: null }) };
  let page = await render("reminder", "ta9");
  const labels = () => [...page.querySelectorAll("section[aria-label], details[aria-label]")].map((e) => e.getAttribute("aria-label"));
  expect(labels()).toEqual(expect.arrayContaining(["Interviews and events", "Preparation"]));
  expect(labels().indexOf("Interviews and events")).toBe(labels().indexOf("Preparation") - 1);
  expect(page.querySelector('details[aria-label="Interviews and events"] a[href="/tabs/callbacks/cb1"]')).not.toBeNull();
  expect(page.querySelector('details[aria-label="Preparation"]')!.textContent).toContain("Mock with Sam");
  await cleanup!();

  // Applied: the to-apply row now names its application, and the job list carries both ids.
  answer = (q) =>
    q.table === "application_reminders" && !q.single
      ? { data: [{ id: "ta9", created_at: "2026-12-01T00:00:00Z", deleted_at: "2026-12-02T00:00:00Z", company: "Northwind Clinic", position: "Charge Nurse",
          noted_date: "2026-12-01", application_id: "app1", reminder_id: null }], error: null }
      : q.table === "applications" && !q.single ? { data: [{ ...APP, created_at: "2026-12-02T00:00:00Z", deleted_at: null }], error: null }
      : linkedTo("ta9")(q);
  rpcs = { opportunity_id: () => ({ data: "ta9", error: null }), interview_event_opportunities: () => ({ data: [{ callback_id: "cb1", opportunity_id: "ta9" }], error: null }) };
  page = await render();
  expect(page.querySelector('details[aria-label="Interviews and events"] a[href="/tabs/callbacks/cb1"]')).not.toBeNull();
  expect(page.querySelector('details[aria-label="Preparation"]')!.textContent).toContain("Mock with Sam");
});

it("filled folds count what's inside, and the empty hints go once there's something", async () => {
  answer = db;
  const item = (id: string, kind: string, label: string) => ({
    id, kind, label, body: kind === "note" ? "Ask about nights" : null, url: kind === "link" ? "https://example.org/packet" : null,
    file_path: kind === "file" ? `u/${id}.pdf` : null, file_name: kind === "file" ? `${id}.pdf` : null, file_type: kind === "file" ? "application/pdf" : null,
    file_bytes: kind === "file" ? 2048 : null, created_at: "2026-12-03T12:00:00Z",
  });
  rpcs = { list_job_attachments: () => ({ data: [item("a1", "file", "Packet"), item("a2", "file", "Badge photo"), item("a3", "link", "Portal")], error: null }) };
  const page = await render();
  const fold = page.querySelector<HTMLDetailsElement>('details[aria-label="Attachments"]')!;
  expect([fold.open, fold.querySelector(".fold-summary")!.textContent]).toEqual([false, "2 files, 1 link"]);
  expect(fold.textContent).toContain("Badge photo");
  expect(fold.textContent).not.toContain("Files up to 10 MB");
  await cleanup!();
  cleanup = null;

  rpcs = {};
  expect((await render()).querySelector('details[aria-label="Attachments"]')!.textContent).toContain("Files up to 10 MB each");
});
