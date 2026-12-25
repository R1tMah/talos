// @vitest-environment happy-dom
// 9F wave 2: the Contacts section on a job's page, against a fake database. Who's listed and how,
// the exact writes behind Link, New contact, Complete and Unlink, duplicates offered before a new
// contact is made, "already linked", the one Undo for a quick-add, and hiding the section where
// the contacts migration isn't applied. That a saved role's links survive applying is the
// database's (scripts/check-contacts.mjs); here, the section reads by whichever id the page has.
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { JobTarget } from "@/lib/resumeData";

const T = "2026-12-01T10:00:00Z";
const contactRow = (id: string, name: string, more: Record<string, unknown> = {}) => ({
  id, user_id: "u", name, organization: null, role: null, kind: null, email: null, phone: null, link: null, notes: null, reminder_id: null,
  archived_at: null, deleted_at: null, created_at: T, updated_at: T, ...more,
});
const linkRow = (id: string, contactId: string) => ({ id, user_id: "u", contact_id: contactId, opportunity_id: "opp", relationship: null, created_at: T, updated_at: T, deleted_at: null });

let tables: Record<string, Record<string, unknown>[]>;
let links: Record<string, Record<string, unknown>[]>;
let answers: Record<string, unknown>;
let missing: string[];
const rpcs: [string, Record<string, unknown>][] = [];

function query(table: string) {
  const filters: ((r: Record<string, unknown>) => boolean)[] = [];
  const b: Record<string, unknown> = {};
  for (const m of ["select", "order", "limit"]) b[m] = () => b;
  b.is = (c: string, v: unknown) => (filters.push((r) => (v === null ? r[c] == null : r[c] === v)), b);
  b.in = (c: string, v: unknown[]) => (filters.push((r) => v.includes(r[c])), b);
  b.gt = () => ({ then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok) });
  b.then = (ok: (v: unknown) => unknown) =>
    Promise.resolve(missing.includes(table) ? { data: null, error: { code: "PGRST205" } } : { data: (tables[table] ?? []).filter((r) => filters.every((f) => f(r))), error: null }).then(ok);
  return b;
}
const client = {
  from: query,
  rpc: async (fn: string, args: Record<string, unknown>) => {
    rpcs.push([fn, args]);
    if (missing.includes(fn)) return { data: null, error: { code: "PGRST202" } };
    if (fn === "list_opportunity_contacts") return { data: links[String(args.p_record_id)] ?? [], error: null };
    const a = answers[fn];
    return { data: typeof a === "function" ? a(args) : a ?? null, error: null };
  },
};
vi.mock("@/utils/supabase/client", () => ({ createClient: () => client }));
vi.mock("next/link", async () => {
  const { createElement } = await import("react");
  return { default: ({ href, children, ...rest }: { href: string; children: unknown }) => createElement("a", { href, ...rest }, children as never) };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { JobContactsSection } = await import("@/components/contacts/job/JobContactsSection");
const { onToast } = await import("@/lib/undo");
const { jobContactPickerRows } = await import("@/lib/contacts/jobContactPickerRows");
const { jobContactWriteError } = await import("@/lib/contacts/jobContactWriteError");
const { contactSubtitle } = await import("@/lib/contacts/contactSubtitle");
const { contactFrom } = await import("@/lib/contacts/contactFrom");

const job = (kind: JobTarget["kind"], id: string): JobTarget => ({
  kind, id, company: "Mercy General", position: "Staff Nurse", status: kind === "application" ? "Applied" : null, date: null,
  jobDescription: "", jobDescriptionUpdatedAt: null, postingUrl: "", resumeName: null, applicationId: null,
});

let toasts: { text: string; action?: { label: string; run: () => void } }[] = [];
let offToast: () => void;
let cleanup: (() => Promise<void>) | null = null;
beforeEach(() => {
  rpcs.length = 0;
  missing = [];
  answers = {};
  toasts = [];
  offToast = onToast((t) => toasts.push(t));
  tables = {
    contacts: [
      contactRow("sam", "Sam Rivera", { role: "Recruiter", organization: "Mercy General", reminder_id: "r-sam" }),
      contactRow("jo", "Jo Park", { archived_at: T }),
      contactRow("ana", "Ana Núñez", { role: "Charge nurse", organization: "Northwind Clinic" }),
      contactRow("old", "Old Friend", { archived_at: T, organization: "Mercy General" }),
    ],
    contact_interactions: [{ id: "i1", contact_id: "sam", occurred_on: "2026-12-03", deleted_at: null }],
    reminders: [
      { id: "r-sam", body: "Send thank-you note", due_date: "2026-12-30", surface_date: null, done_at: null, deleted_at: null },
    ],
  };
  // The same links from either id: a saved role and the application it became share one opportunity.
  links = { "to-apply-1": [linkRow("l-sam", "sam"), linkRow("l-jo", "jo")], "app-1": [linkRow("l-sam", "sam"), linkRow("l-jo", "jo")] };
});
afterEach(async () => {
  offToast();
  await cleanup?.();
  cleanup = null;
});

async function render(el: ReturnType<typeof createElement>) {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  await act(async () => root.render(el));
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
  await settle();
  return container;
}
const settle = async () => {
  for (let i = 0; i < 6; i++) await act(async () => new Promise((r) => setTimeout(r, 0)));
};
const button = (text: string) => {
  const b = [...document.querySelectorAll("button")].find((x) => x.textContent?.trim() === text || x.getAttribute("aria-label") === text);
  if (!b) throw new Error(`No button "${text}" in: ${document.body.textContent}`);
  return b;
};
const click = async (text: string) => {
  await act(async () => button(text).click());
  await settle();
};
// React tracks an input's value itself: set it through the native setter so onChange fires.
const type = async (el: HTMLInputElement, value: string) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await settle();
};
const input = (label: string) => {
  const byAria = document.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
  if (byAria) return byAria;
  const l = [...document.querySelectorAll("label")].find((x) => x.querySelector(".label")?.textContent === label);
  if (!l) throw new Error(`No field "${label}"`);
  return l.querySelector("input")!;
};
const writes = () => rpcs.filter(([fn]) => fn !== "list_opportunity_contacts");

describe("the section", () => {
  it("lists each linked contact: name, role and organization, last contact, its own follow-up, archived flagged, linked to its page", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-31T12:00:00") });
    const page = await render(createElement(JobContactsSection, { job: job("application", "app-1") }));
    vi.useRealTimers();
    const section = page.querySelector<HTMLDetailsElement>('details[aria-label="Contacts"]')!;
    // An overdue follow-up opens the fold by itself, and its closed row says so.
    expect(section.querySelector(".fold-summary")!.textContent).toBe("Sam Rivera +1 · Follow-up due");
    expect(section.open).toBe(true);
    expect(section.textContent).toContain("Sam Rivera");
    expect(section.textContent).toContain("Recruiter · Mercy General");
    expect(section.textContent).toContain("Last contact Dec 3, 2026");
    expect(section.textContent).toContain("Follow-up: Send thank-you note");
    // Worded as on the Contacts list and Reminders: plain, no count of days.
    expect(section.textContent).toContain("Overdue, Dec 30");
    expect(section.textContent).toContain("Jo Park");
    expect(section.textContent).toContain("No conversations logged");
    expect(section.textContent).toContain("Archived");
    expect([...section.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(["/tabs/contacts/sam", "/tabs/contacts/jo"]);
    expect(rpcs[0]).toEqual(["list_opportunity_contacts", { p_record_id: "app-1" }]);
  });

  it("a saved role shows the same contacts as the application it became, read by the page's own id", async () => {
    const saved = await render(createElement(JobContactsSection, { job: job("reminder", "to-apply-1") }));
    const before = saved.querySelector('details[aria-label="Contacts"]')!.textContent;
    await cleanup!();
    const applied = await render(createElement(JobContactsSection, { job: job("application", "app-1") }));
    expect(applied.querySelector('details[aria-label="Contacts"]')!.textContent).toBe(before);
    expect(rpcs.map(([, a]) => a.p_record_id)).toEqual(["to-apply-1", "app-1"]);
  });

  it("nobody linked: a closed row saying so, and inside it only Add contact", async () => {
    links = {};
    const page = await render(createElement(JobContactsSection, { job: job("application", "app-1") }));
    const fold = page.querySelector<HTMLDetailsElement>('details[aria-label="Contacts"]')!;
    expect(fold.open).toBe(false);
    expect(fold.querySelector(".fold-summary")!.textContent).toBe("None linked");
    expect(fold.querySelectorAll("p")).toHaveLength(0);
    expect([...fold.querySelectorAll(".fold-body button")].map((b) => b.textContent)).toEqual([" Add contact"]);
  });

  it("renders nothing where the contacts migration isn't applied", async () => {
    missing = ["list_opportunity_contacts"];
    const page = await render(createElement(JobContactsSection, { job: job("application", "app-1") }));
    expect(page.innerHTML).toBe("");
  });

  it("Complete marks the contact's own reminder done, never the job's next action", async () => {
    answers.complete_reminder = { status: "saved", row: { id: "r-sam" }, action_id: "act-done" };
    await render(createElement(JobContactsSection, { job: job("application", "app-1") }));
    await click("Complete follow-up with Sam Rivera");
    expect(writes()).toEqual([["complete_reminder", { p_id: "r-sam" }]]);
  });

  it("Unlink soft-unlinks that link only, with Undo; the contact isn't touched", async () => {
    answers.unlink_contact_opportunity = { status: "saved", row: { id: "l-jo", deleted_at: T }, action_id: "act-unlink", action_ids: ["act-unlink"] };
    await render(createElement(JobContactsSection, { job: job("application", "app-1") }));
    await click("Options for Jo Park");
    await click("Unlink from job");
    expect(writes()).toEqual([["unlink_contact_opportunity", { p_link_id: "l-jo" }]]);
    expect(toasts.at(-1)?.action?.label).toBe("Undo");
  });
});

describe("Add contact", () => {
  it("offers existing contacts first: archived left out, linked ones marked, searchable; Link links this job's id", async () => {
    answers.link_contact_opportunity = { status: "saved", row: { id: "l-ana" }, action_id: "act-link" };
    await render(createElement(JobContactsSection, { job: job("reminder", "to-apply-1") }));
    await click("Add contact");
    const sheet = document.querySelector('[role="dialog"]')!;
    expect(sheet.textContent).toContain("Sam Rivera");
    expect(sheet.textContent).toContain("Linked");
    expect(sheet.textContent).not.toContain("Jo Park");
    expect(sheet.textContent).not.toContain("Old Friend");
    await type(input("Search contacts"), "nunez");
    expect(sheet.textContent).not.toContain("Sam Rivera");
    await click("Link Ana Núñez");
    expect(writes()).toEqual([["link_contact_opportunity", { p_contact_id: "ana", p_record_id: "to-apply-1", p_relationship: null }]]);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("shows \"already linked\" when the database says so, and writes nothing else", async () => {
    answers.link_contact_opportunity = { status: "already_linked", row: { id: "l-ana" } };
    await render(createElement(JobContactsSection, { job: job("application", "app-1") }));
    await click("Add contact");
    await click("Link Ana Núñez");
    expect(toasts.at(-1)?.text).toBe("Already linked to this job.");
    expect(writes().map(([fn]) => fn)).toEqual(["link_contact_opportunity"]);
  });

  it("New contact: the job's organization filled in, the search as the name; a possible duplicate is offered first", async () => {
    answers.link_contact_opportunity = { status: "saved", row: { id: "l-old" }, action_id: "act-link" };
    await render(createElement(JobContactsSection, { job: job("application", "app-1") }));
    await click("Add contact");
    await type(input("Search contacts"), "old friend");
    await click("New contact");
    expect(input("Name").value).toBe("old friend");
    expect(input("Organization").value).toBe("Mercy General");
    expect(input("Role").value).toBe("");
    await click("Add and link");
    const sheet = document.querySelector('[role="dialog"]')!;
    expect(sheet.getAttribute("aria-label")).toBe("Already in your contacts?");
    expect(sheet.textContent).toContain("Old Friend");
    expect(sheet.textContent).toContain("Archived");
    expect(writes()).toEqual([]);
    await click("Use Old Friend");
    expect(writes()).toEqual([["link_contact_opportunity", { p_contact_id: "old", p_record_id: "app-1", p_relationship: null }]]);
  });

  it("Add new contact anyway: add_contact then the link, under one Undo for both", async () => {
    answers.add_contact = { status: "saved", row: { id: "new-1" }, action_id: "act-add" };
    answers.link_contact_opportunity = { status: "saved", row: { id: "l-new" }, action_id: "act-link" };
    answers.undo_actions = { status: "done", kind: "undo", redo_ids: [] };
    await render(createElement(JobContactsSection, { job: job("application", "app-1") }));
    await click("Add contact");
    await type(input("Search contacts"), "Sam Rivera");
    await click("New contact");
    await type(input("Role"), " Talent partner ");
    await click("Add and link");
    expect(document.querySelector('[role="dialog"]')!.getAttribute("aria-label")).toBe("Already in your contacts?");
    await click("Add new contact");
    expect(writes()).toEqual([
      ["add_contact", { p_name: "Sam Rivera", p_organization: "Mercy General", p_role: "Talent partner", p_kind: null, p_email: null, p_phone: null, p_link: null, p_notes: null }],
      ["link_contact_opportunity", { p_contact_id: "new-1", p_record_id: "app-1", p_relationship: null }],
    ]);
    const t = toasts.at(-1)!;
    expect(t.text).toBe("Contact added to this job");
    await act(async () => t.action!.run());
    expect(writes().at(-1)).toEqual(["undo_actions", { p_ids: ["act-link", "act-add"], p_main: "act-link" }]);
  });

  it("no likely duplicate: added and linked straight away", async () => {
    answers.add_contact = { status: "saved", row: { id: "new-2" }, action_id: "act-add" };
    answers.link_contact_opportunity = { status: "saved", row: { id: "l-new" }, action_id: "act-link" };
    await render(createElement(JobContactsSection, { job: job("application", "app-1") }));
    await click("Add contact");
    await click("New contact");
    await type(input("Name"), "Lee Chen");
    await click("Add and link");
    expect(writes().map(([fn]) => fn)).toEqual(["add_contact", "link_contact_opportunity"]);
  });

  it("the name is required", async () => {
    await render(createElement(JobContactsSection, { job: job("application", "app-1") }));
    await click("Add contact");
    await click("New contact");
    expect(button("Add and link").disabled).toBe(true);
  });
});

describe("helpers", () => {
  const item = (id: string, name: string, more: Record<string, unknown> = {}) => ({ contact: contactFrom(contactRow(id, name, more) as never), lastContactOn: null, followUp: null });

  it("picker rows: archived out, the rest searched in order, linked flagged", () => {
    const all = [item("a", "Ana", { organization: "Acme" }), item("b", "Ben", { archived_at: T, organization: "Acme" }), item("c", "Cy", { role: "Recruiter", organization: "Acme" })];
    expect(jobContactPickerRows(all, new Set(["c"]), "acme").map((r) => [r.item.contact.id, r.linked])).toEqual([["a", false], ["c", true]]);
    expect(jobContactPickerRows(all, new Set(), "recruiter").map((r) => r.item.contact.id)).toEqual(["c"]);
  });

  it("write errors in plain words; saved is none", () => {
    expect(jobContactWriteError({ status: "saved", row: null, reminder: null, actionId: "a", actionIds: ["a"] })).toBeNull();
    expect(jobContactWriteError({ status: "already_linked", row: null })).toBe("Already linked to this job.");
    expect(jobContactWriteError({ status: "invalid", detail: "Name is too long." })).toBe("Name is too long.");
    expect(jobContactWriteError({ status: "failed" })).toMatch(/Try again/);
  });

  it("subtitle: role and organization, either alone, or none", () => {
    expect(contactSubtitle({ role: "Recruiter", organization: "Acme" })).toBe("Recruiter · Acme");
    expect(contactSubtitle({ role: null, organization: "Acme" })).toBe("Acme");
    expect(contactSubtitle({ role: null, organization: null })).toBe("");
  });
});
