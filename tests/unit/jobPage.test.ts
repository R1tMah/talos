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
const client = {
  from: query,
  rpc: async (fn: string) =>
    fn === "get_opportunity_details" ? details()
    : fn === "list_resume_files" || fn === "list_job_attachments" ? { data: [], error: null }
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
  return { data: [], error: null };
};

let cleanup: (() => Promise<void>) | null = null;
afterEach(async () => {
  await cleanup?.();
  cleanup = null;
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
  const page = await render();
  const sections = [...page.querySelectorAll("section[aria-label], details > summary")].map((e) => e.getAttribute("aria-label") ?? e.textContent);
  expect(sections.slice(0, 5)).toEqual(["Where it stands", "Next action", "Events", "Status history", "Job description"]);
  // An account with no base resume: the tools offer Copy as prompt and the optional builder, not Tailor resume.
  expect(sections.slice(-2)).toEqual(["Resume tools", "Copy as prompt"]);
  expect(page.querySelector("details")!.open).toBe(false);

  const text = page.textContent!;
  // The user's own status as typed; a custom status with no stage yet says so plainly.
  expect(text).toContain("Interview 2");
  expect(text).toContain("Unclassified · no stage set for this status");
  expect(text).toContain("Saved on Nov 28, 2026 · Applied on Dec 2, 2026");
  expect(text).toContain("Send references to Ana");
  expect(text).toContain("Due Dec 29, 2026");
  expect(page.querySelector('a[href="/tabs/callbacks/cb1"]')).not.toBeNull();
  const history = [...page.querySelectorAll('section[aria-label="Status history"] li')].map((li) => li.textContent);
  expect(history).toEqual(["Nov 28, 2026Saved", "Dec 2, 2026Applied", "Dec 8, 2026Applied → Interview", "Dec 15, 2026Interview → Interview 2"]);
  // Tailor resume is tucked away, not the primary button.
  expect(page.querySelector(".btn-primary")?.textContent).toBe("Change status");
  expect(text).not.toMatch(/\bOA\b|LeetCode/);
});

it("a failed stage read offers Retry and hides the next action rather than inviting a second one", async () => {
  answer = (q) => (q.table === "application_status_stages" ? { data: null, error: { code: "500" } } : db(q));
  const page = await render();
  expect(page.textContent).toContain("Couldn’t load its stage and history.");
  expect(page.querySelector('section[aria-label="Next action"]')).toBeNull();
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
  const sections = [...page.querySelectorAll("section[aria-label]")].map((e) => e.getAttribute("aria-label"));
  expect(sections.slice(0, 5)).toEqual(["Where it stands", "Next action", "Events", "Preparation", "Status history"]);
  const prep = page.querySelector('section[aria-label="Preparation"]')!;
  expect(prep.textContent).toContain("Portfolio work");
  expect(prep.textContent).toContain("1 piece");
  expect(prep.textContent).toContain("Care plan sample");
  expect(prep.textContent).not.toContain("Not this job");
  expect(prep.textContent).not.toContain("No job");
  expect([...prep.querySelectorAll("button")].map((b) => b.textContent)).toContain(" Log preparation");
});
