// @vitest-environment happy-dom
// The Preparation screen against a stand-in database (9E-02/03/05/06): entries and their job,
// "What you did" counting effort only (outcomes are Callbacks'), "Nothing logged" for an empty
// period, a section and a count for each specialist tool that's on (Preparation is their hub),
// and one quiet line where the log isn't on the database.

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
let tables: Record<string, Row[] | Row> = {};
let missing = new Set<string>();
const reads: string[] = [];

const query = (table: string) => {
  const filters: ((r: Row) => boolean)[] = [];
  let head = false, single = false;
  const b: Record<string, unknown> = {};
  b.select = (_c: string, o?: { head?: boolean }) => ((head = !!o?.head), b);
  for (const m of ["order", "limit", "or", "in", "not"]) b[m] = () => b;
  b.is = (k: string, v: unknown) => (v === null && filters.push((r) => r[k] == null), b);
  b.eq = (k: string, v: unknown) => (k !== "id" && filters.push((r) => r[k] === v), b);
  b.gte = (k: string, v: string) => (filters.push((r) => String(r[k]) >= v), b);
  b.lte = (k: string, v: string) => (filters.push((r) => String(r[k]) <= v), b);
  b.gt = (k: string, v: string) => (filters.push((r) => String(r[k]) > v), b);
  b.single = b.maybeSingle = () => ((single = true), b);
  b.then = (ok: (v: unknown) => unknown) => {
    reads.push(table);
    if (missing.has(table)) return Promise.resolve({ data: null, error: { code: "PGRST205" } }).then(ok);
    const t = tables[table] ?? [];
    if (!Array.isArray(t)) return Promise.resolve({ data: t, error: null }).then(ok);
    const rows = t.filter((r) => filters.every((f) => f(r)));
    return Promise.resolve(head ? { data: null, count: rows.length, error: null } : { data: single ? rows[0] ?? null : rows, count: rows.length, error: null }).then(ok);
  };
  return b;
};
const calls: [string, Row][] = [];
const WRITES = ["log_prep_entry", "update_prep_entry", "remove_prep_entry", "add_prep_activity_type", "rename_prep_activity_type", "archive_prep_activity_type", "reorder_prep_activity_types"];
const client = {
  from: query,
  rpc: async (fn: string, args: Row = {}) => {
    if (missing.has(fn)) return { data: null, error: { code: "PGRST202" } };
    if (!WRITES.includes(fn)) return { data: [], error: null };
    calls.push([fn, args]);
    return { data: { status: "saved", row: {}, action_id: `act-${calls.length}`, action_ids: [`act-${calls.length}`] }, error: null };
  },
  auth: { getClaims: async () => ({ data: null }), getSession: async () => ({ data: { session: null } }) },
};
vi.mock("@/utils/supabase/client", () => ({ createClient: () => client }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace() {}, push() {} }), usePathname: () => "/tabs/prep" }));
vi.mock("next/link", async () => {
  const { createElement } = await import("react");
  return { default: ({ href, children, ...rest }: { href: string; children: unknown }) => createElement("a", { href, ...rest }, children as never) };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { PrepScreen } = await import("@/components/prep/PrepScreen");
const { onToast } = await import("@/lib/undo");
const toasts: { text: string; action?: { label: string } }[] = [];
onToast((t) => void toasts.push(t));

const at = (d: string) => `${d}T15:00:00Z`;
const type = (id: string, name: string, position: number) => ({ id, name, position, archived_at: null, created_at: at("2026-12-01"), deleted_at: null });
const entry = (id: string, d: string, typeId: string, extra: Row = {}) => ({
  id, logical_date: d, activity_type_id: typeId, duration_minutes: null, quantity: null, unit: null, notes: null, resources: null,
  opportunity_id: null, created_at: at(d), deleted_at: null, ...extra,
});

function seed(archived: string[]) {
  missing = new Set();
  tables = {
    settings: { archived_tabs: archived, chess_username: null, user_id: "u" },
    prep_activity_types: [type("t1", "Role research", 1), type("t2", "Interview practice", 2), type("t3", "Portfolio work", 3)],
    prep_entries: [
      entry("e1", "2026-12-22", "t1", { duration_minutes: 30 }),
      entry("e2", "2026-12-23", "t2", { duration_minutes: 45, notes: "  Practised answers\n  out loud " }),
      entry("e3", "2026-12-24", "t2", { duration_minutes: 45 }),
      entry("e4", "2026-12-21", "t3", { quantity: 1, unit: "piece", opportunity_id: "app1" }),
    ],
    callbacks: [{ id: "cb1", logical_date: "2026-12-22", kind: "Interview", company: "City Library", created_at: at("2026-12-22"), deleted_at: null }],
    interview_events: [],
    interview_event_changes: [],
    opportunities_v1: [],
    leetcode_log: [{ id: "l1", logical_date: "2026-12-23", deleted_at: null }, { id: "l2", logical_date: "2026-12-23", deleted_at: null }],
    notes: [],
    applications: [{
      id: "app1", company: "City Library", position: "Library Assistant", applied_date: "2026-12-01", status: "Applied",
      created_at: at("2026-12-01"), deleted_at: null, reminder_id: null, resume_name: null,
    }],
    application_reminders: [],
    application_statuses: [{ id: "s1", name: "Applied", key: "applied", deleted_at: null }],
    application_status_stages: [],
  };
}

let cleanup: (() => Promise<void>) | null = null;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 24, 15, 0));
  localStorage.clear();
  calls.length = 0;
  toasts.length = 0;
});
afterEach(async () => {
  await cleanup?.();
  cleanup = null;
  vi.useRealTimers();
});

async function render() {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  await act(async () => root.render(createElement(PrepScreen)));
  for (let i = 0; i < 3; i++) await act(async () => new Promise((r) => setTimeout(r, 0)));
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
  return container;
}

const group = (page: HTMLElement, title: string) =>
  [...page.querySelectorAll("h3")].find((h) => h.textContent === title)!.parentElement!.textContent!;

async function typeDate(input: HTMLInputElement, value: string) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  await act(async () => {
    set.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  for (let i = 0; i < 3; i++) await act(async () => new Promise((r) => setTimeout(r, 0)));
}

it("lists entries newest first with their job, and this week's totals, effort only", async () => {
  seed([]);
  const page = await render();
  const names = [...page.querySelectorAll('section[aria-label="Entries"] li')].map((li) => li.querySelector("span:nth-child(2)")!.textContent);
  expect(names).toEqual(["Interview practice", "Interview practice", "Role research", "Portfolio work"]);
  expect(page.textContent).toContain("For City Library · Library Assistant");
  // Notes stay folded away, exactly as written.
  expect(page.querySelector(`section[aria-label="Entries"] details p`)!.textContent).toBe("  Practised answers\n  out loud ");

  const logged = group(page, "What you did");
  expect(logged).toContain("4 entries logged · 2 h");
  expect(logged).toContain("Interview practice: 2 entries · 1 h 30 min");
  expect(logged).toContain("Role research: 1 entry · 30 min");
  expect(logged).toContain("Portfolio work: 1 entry");
  expect(logged).toContain("1 piece");
  expect(logged).not.toContain("Interview: ");
  // Effort only: what came back is on Callbacks, and only a link says so.
  expect([...page.querySelectorAll("h3")].map((h) => h.textContent)).not.toContain("What came back");
  expect(page.textContent).not.toContain("Interviews: 1");
  expect(page.querySelector('a[href="/tabs/callbacks"]')).not.toBeNull();
  expect(page.textContent).not.toMatch(/\bratio|\brate\b|streak|target|keep it up|great job|%/i);
  // The summary is a closed fold above the entries, its row carrying the week's gist.
  const summary = page.querySelector<HTMLDetailsElement>('details[aria-label="What you did"]')!;
  expect(summary.open).toBe(false);
  expect(summary.querySelector(".fold-summary")!.textContent).toBe("This week · 4 entries logged · 2 h · LeetCode: 2 problems logged · System design mocks: 0 logged · AI-assisted mocks: 0 logged");
});

const practice = (page: HTMLElement) => page.querySelector('section[aria-label="Practice"]');

it("an owner-like account with LeetCode on sees its count and its section; with it off, neither", async () => {
  seed(["sysdesign", "aiassisted", "behavioral"]);
  let page = await render();
  expect(group(page, "What you did")).toContain("Practice");
  expect(group(page, "What you did")).toContain("LeetCode: 2 problems logged");
  expect(group(page, "What you did")).not.toContain("System design");
  const sections = practice(page)!;
  expect([...sections.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(["/tabs/leetcode"]);
  expect(sections.textContent).toContain("LeetCode");
  // Right under the summary, above the entries, however long they run.
  const order = [...page.querySelectorAll("section")].map((x) => x.getAttribute("aria-label"));
  expect(order.indexOf("Practice")).toBeGreaterThan(-1);
  expect(order.indexOf("Practice")).toBeLessThan(order.indexOf("Entries"));
  const summary = page.querySelector('details[aria-label="What you did"]')!;
  expect(summary.compareDocumentPosition(sections) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  await cleanup!();

  seed(["leetcode", "sysdesign", "aiassisted", "behavioral"]);
  page = await render();
  expect(page.textContent).not.toMatch(/LeetCode|Practice|System design|AI-assisted/);
  expect(practice(page)).toBeNull();
});

it("every section on: one row each, opening its tool, with its counts", async () => {
  seed(["behavioral"]);
  (tables.notes as Row[]).push(
    { id: "n1", kind: "sysdesign", logical_date: "2026-12-22", deleted_at: null },
    { id: "n2", kind: "sysdesign", logical_date: "2026-12-01", deleted_at: null },
  );
  const page = await render();
  const rows = [...practice(page)!.querySelectorAll("a")];
  expect(rows.map((a) => a.getAttribute("href"))).toEqual(["/tabs/leetcode", "/tabs/sysdesign", "/tabs/aiassisted"]);
  expect(rows[1].textContent).toContain("1 mock this week · 2 in all");
  expect(rows[2].textContent).toContain("No mocks yet");
  expect(group(page, "What you did")).toContain("System design mocks: 1 logged");
});

it("with only LeetCode on and its own log off, Preparation shows just that section", async () => {
  seed(["prep", "sysdesign", "aiassisted", "behavioral"]);
  const page = await render();
  expect(practice(page)).not.toBeNull();
  expect(page.querySelector('section[aria-label="Entries"]')).toBeNull();
  expect(button(page, "Log")).toBeUndefined();
  expect(button(page, "Manage activities")).toBeUndefined();
  expect(page.textContent).toContain("Your own preparation log is off.");
  expect(page.textContent).not.toContain("Hidden");
  const did = group(page, "What you did");
  expect(did).toContain("LeetCode: 2 problems logged");
  expect(did).not.toContain("entries logged");
  expect(did).not.toContain("Preparation log");
  expect(page.querySelector('details[aria-label="What you did"] .fold-summary')!.textContent).toBe("This week · LeetCode: 2 problems logged");
});

it("an empty period reads Nothing logged, never no effort", async () => {
  seed(["leetcode", "sysdesign", "aiassisted"]);
  const page = await render();
  const custom = [...page.querySelectorAll("button")].find((b) => b.textContent === "Pick dates")!;
  await act(async () => custom.click());
  const [from, to] = [...page.querySelectorAll<HTMLInputElement>('details[aria-label="What you did"] input[type="date"]')];
  await typeDate(from, "2026-11-01");
  await typeDate(to, "2026-11-30");
  expect(page.textContent).toContain("Nov 1, 2026 – Nov 30, 2026");
  expect(page.querySelector('details[aria-label="What you did"] .fold-summary')!.textContent).toMatch(/^Nov 1 – Nov 30 · Nothing logged/);
  expect(group(page, "What you did")).toContain("Nothing logged");
  expect(page.textContent).not.toMatch(/no effort|no work/i);
});

it("where the log isn't on the database yet, says so in one line", async () => {
  seed([]);
  missing = new Set(["prep_activity_types", "prep_entries"]);
  const page = await render();
  expect(page.textContent).toContain("Preparation isn’t available yet.");
  expect(page.querySelector("button")).toBeNull();
});

const settle = async () => {
  for (let i = 0; i < 3; i++) await act(async () => new Promise((r) => setTimeout(r, 0)));
};
const button = (root: ParentNode, text: string) => [...root.querySelectorAll("button")].find((b) => b.textContent?.trim() === text)!;
async function typeInto(el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string) {
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  });
}

it("logs a new activity by name for a job, edits keeping the link, and removes after confirming, each with Undo", async () => {
  seed([]);
  const page = await render();

  await act(async () => button(page, "Log").click());
  let sheet = page.querySelector<HTMLElement>('[role="dialog"]')!;
  expect([...sheet.querySelectorAll("button[aria-pressed]")].map((b) => b.textContent)).toEqual(["Role research", "Interview practice", "Portfolio work"]);
  await typeInto(sheet.querySelector('input[aria-label="Or type another activity"]')!, "Mock interview");
  await typeInto(sheet.querySelector('input[inputmode="numeric"]')!, "30");
  await typeInto(sheet.querySelector("select")!, "app1");
  // Only the summary reads events here: it must read again once the entry is saved.
  const summaryReads = () => reads.filter((t) => t === "interview_events").length;
  const before = summaryReads();
  await act(async () => button(sheet, "Log").click());
  await settle();
  expect(summaryReads()).toBeGreaterThan(before);
  expect(calls[0]).toEqual(["log_prep_entry", expect.objectContaining({
    p_date: "2026-12-24", p_activity_type_id: null, p_activity_name: "Mock interview", p_duration_minutes: 30, p_record_id: "app1",
  })]);
  expect(toasts.at(-1)).toMatchObject({ text: "Saved: Mock interview, Dec 24", action: { label: "Undo" } });
  expect(page.querySelector('[role="dialog"]')).toBeNull();

  // The portfolio entry, linked to the job: saving without touching the job keeps the link as stored.
  await act(async () => page.querySelector<HTMLButtonElement>('button[aria-label="Edit Portfolio work, Dec 21"]')!.click());
  sheet = page.querySelector<HTMLElement>('[role="dialog"]')!;
  expect(sheet.querySelectorAll("select")[1].value).toBe("app1");
  await typeInto(sheet.querySelector('input[inputmode="decimal"]')!, "2");
  await act(async () => button(sheet, "Save").click());
  await settle();
  expect(calls[1]).toEqual(["update_prep_entry", expect.objectContaining({ p_id: "e4", p_activity_type_id: "t3", p_quantity: 2, p_unit: "piece", p_keep_link: true, p_record_id: null })]);
  expect(toasts.at(-1)).toMatchObject({ action: { label: "Undo" } });

  await act(async () => page.querySelector<HTMLButtonElement>('button[aria-label="Edit Role research, Dec 22"]')!.click());
  sheet = page.querySelector<HTMLElement>('[role="dialog"]')!;
  await act(async () => button(sheet, "Remove").click());
  sheet = page.querySelector<HTMLElement>('[role="dialog"]')!;
  expect(sheet.getAttribute("aria-label")).toBe("Remove entry?");
  expect(calls).toHaveLength(2);
  await act(async () => button(sheet, "Remove").click());
  await settle();
  expect(calls[2]).toEqual(["remove_prep_entry", { p_id: "e1" }]);
  expect(toasts.at(-1)).toMatchObject({ text: "Saved: removed Role research, Dec 22", action: { label: "Undo" } });
});

it("manages activities: add, rename, archive, bring back and reorder, each with Undo", async () => {
  seed([]);
  (tables.prep_activity_types as Row[]).push({ ...type("t4", "Skill practice", 4), archived_at: at("2026-12-02") });
  const page = await render();
  await act(async () => button(page, "Manage activities").click());
  const sheet = page.querySelector<HTMLElement>('[role="dialog"]')!;
  expect(sheet.textContent).toContain("Renaming changes the name on past entries too.");

  await typeInto(sheet.querySelector('input[aria-label="New activity"]')!, "Networking");
  await act(async () => button(sheet, "Add").click());
  await settle();
  await act(async () => sheet.querySelector<HTMLButtonElement>('button[aria-label="Move Interview practice up"]')!.click());
  await settle();
  await act(async () => button(sheet.querySelector('.row')!, "Rename").click());
  await typeInto(sheet.querySelector('input[aria-label="New name for Role research"]')!, "Researching roles");
  await act(async () => button(sheet, "Save").click());
  await settle();
  await act(async () => sheet.querySelector<HTMLButtonElement>('button[aria-label="Archive Portfolio work"]')!.click());
  await settle();
  await act(async () => sheet.querySelector<HTMLButtonElement>('button[aria-label="Bring back Skill practice"]')!.click());
  await settle();

  expect(calls).toEqual([
    ["add_prep_activity_type", { p_name: "Networking" }],
    ["reorder_prep_activity_types", { p_ids: ["t2", "t1", "t3", "t4"] }],
    ["rename_prep_activity_type", { p_id: "t1", p_name: "Researching roles" }],
    ["archive_prep_activity_type", { p_id: "t3", p_archived: true }],
    ["archive_prep_activity_type", { p_id: "t4", p_archived: false }],
  ]);
  expect(toasts).toHaveLength(5);
  for (const t of toasts) expect(t.action?.label).toBe("Undo");
});
