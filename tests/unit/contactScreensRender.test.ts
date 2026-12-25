// @vitest-environment happy-dom
// The Contacts screens as rendered (components/contacts/**), against stand-in loaders and writes:
// the list, the add sheet's duplicate offer, completing a follow-up (offered, never forced, as a
// conversation), and what removing a contact says before it calls the write.

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ContactDetail, ContactListItem, Contact } from "@/lib/contacts/Contact";

const saved = { status: "saved", row: { id: "new1" }, reminder: null, actionId: "x", actionIds: ["x"] } as const;
const api = vi.hoisted(() => ({
  add: vi.fn(), update: vi.fn(), archive: vi.fn(), remove: vi.fn(), setFollowUp: vi.fn(), changeFollowUp: vi.fn(),
  completeFollowUp: vi.fn(), clearFollowUp: vi.fn(), link: vi.fn(), setRelationship: vi.fn(), unlink: vi.fn(),
  addInteraction: vi.fn(), updateInteraction: vi.fn(), removeInteraction: vi.fn(),
}));
const loads = vi.hoisted(() => ({ list: vi.fn(), one: vi.fn() }));
const push = vi.hoisted(() => vi.fn());
vi.mock("@/lib/contacts/contactsApi", () => ({ contactsApi: api }));
vi.mock("@/lib/contacts/loadContacts", () => ({ loadContacts: loads.list }));
vi.mock("@/lib/contacts/loadContact", () => ({ loadContact: loads.one }));
vi.mock("@/lib/undo", () => ({ useDataChanged: () => {}, showToast: () => {}, announceWrite: () => {}, dataChanged: () => {} }));
vi.mock("@/components/ExportButton", () => ({ ExportButton: () => null }));
vi.mock("@/lib/archivedTabs", () => ({ useArchivedTabs: () => ({ archived: new Set() }), setTabArchived: vi.fn() }));
vi.mock("@/lib/date", async (orig) => ({ ...(await orig<typeof import("@/lib/date")>()), logicalToday: () => "2026-12-24" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace() {} }) }));
vi.mock("next/link", async () => {
  const { createElement } = await import("react");
  return { default: ({ href, children, ...rest }: { href: string; children: unknown }) => createElement("a", { href, ...rest }, children as never) };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { ContactsScreen } = await import("@/components/contacts/ContactsScreen");
const { ContactPage } = await import("@/components/contacts/ContactPage");

const contact = (o: Partial<Contact> = {}): Contact => ({
  id: "c1", name: "Ana Pérez", organization: "Northwind Clinic", role: "Recruiter", kind: "recruiter", email: "ana@northwind.example", phone: null,
  link: null, notes: "Prefers mornings. Private.", reminderId: "r1", archived: false, created: "2026-12-01T00:00:00Z", updated: "2026-12-01T00:00:00Z", ...o,
});
const LIST: ContactListItem[] = [
  { contact: contact(), lastContactOn: "2026-12-03", followUp: { id: "r1", body: "Send portfolio link", due: "2026-12-20", surface: null } },
  { contact: contact({ id: "c2", name: "Ben Ode", organization: null, role: null, kind: null, email: null, notes: null, reminderId: null }), lastContactOn: null, followUp: null },
  { contact: contact({ id: "c3", name: "Cleo Ray", organization: "Contoso", notes: null, reminderId: null, archived: true }), lastContactOn: null, followUp: null },
];
const DETAIL: ContactDetail = {
  ...LIST[0],
  interactions: [{ id: "i1", contactId: "c1", occurredOn: "2026-12-03", kind: "call", summary: "Talked about the night shift role", opportunityId: "t1", created: "2026-12-03T00:00:00Z" }],
  opportunities: [{ linkId: "l1", relationship: "recruiter", opportunityId: "t1", organization: "Northwind Clinic", role: "Charge Nurse", stage: "applied", applicationId: "a1", toApplyId: "t1" }],
};

let cleanup: (() => Promise<void>) | null = null;
beforeEach(() => {
  vi.clearAllMocks();
  loads.list.mockResolvedValue({ status: "ready", data: LIST });
  loads.one.mockResolvedValue({ status: "ready", data: DETAIL });
});
afterEach(async () => {
  await cleanup?.();
  cleanup = null;
});

async function render(el: ReturnType<typeof createElement>) {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  await act(async () => root.render(el));
  await act(async () => new Promise((r) => setTimeout(r, 0)));
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
  return container;
}
const button = (root: ParentNode, text: string) => {
  const b = [...root.querySelectorAll("button")].find((x) => x.textContent?.trim() === text);
  if (!b) throw new Error(`no button "${text}" in: ${[...root.querySelectorAll("button")].map((x) => x.textContent).join(" | ")}`);
  return b;
};
const click = async (el: Element) => act(async () => void (el as HTMLElement).click());
async function type(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const field = (root: ParentNode, label: string) =>
  [...root.querySelectorAll("label")].find((l) => l.querySelector(".label")?.textContent === label)!.querySelector("input, textarea, select") as HTMLInputElement;

it("the list: current contacts by name with last contact and follow-up, no notes; search and Archived", async () => {
  const page = await render(createElement(ContactsScreen));
  const rows = () => [...page.querySelectorAll('a[href^="/tabs/contacts/"]')].map((a) => a.textContent);
  expect(rows()).toEqual([
    "Ana PérezRecruiter · Northwind ClinicLast contact Dec 3, 2026Follow-up: Send portfolio link · Overdue, Dec 20",
    "Ben OdeNo conversations logged",
  ]);
  expect(page.textContent).not.toContain("Prefers mornings");

  await type(page.querySelector('input[type="search"]')!, "mornings");
  expect(rows()).toEqual([expect.stringContaining("Ana Pérez")]);
  expect(page.textContent).not.toContain("Prefers mornings");
  await type(page.querySelector('input[type="search"]')!, "");

  await click(button(page, "Archived (1)"));
  expect(rows()).toEqual([expect.stringContaining("Cleo Ray")]);
});

it("an empty list says so in one sentence and offers Add", async () => {
  loads.list.mockResolvedValue({ status: "ready", data: [] });
  const page = await render(createElement(ContactsScreen));
  expect(page.querySelector("main")!.textContent).toBe("ContactsNo contacts yet. Add someone you’ve met or want to remember. Add contact");
});

it("a database without contacts says they aren't available, without failing", async () => {
  loads.list.mockResolvedValue({ status: "unavailable" });
  const page = await render(createElement(ContactsScreen));
  expect(page.textContent).toContain("Contacts aren’t available yet.");
});

it("adding someone who may already be there offers the existing contact first; Add anyway still adds", async () => {
  api.add.mockResolvedValue(saved);
  const page = await render(createElement(ContactsScreen));
  await click(button(page, "Add contact"));
  await type(field(page, "Name"), "  ana perez ");
  await click(button(page, "Add"));
  expect(api.add).not.toHaveBeenCalled();
  expect(page.textContent).toContain("This contact may be the same person.");

  await click(button(page, "Use Ana Pérez"));
  expect(push).toHaveBeenCalledWith("/tabs/contacts/c1");
  expect(api.add).not.toHaveBeenCalled();

  await click(button(page, "Add contact"));
  await type(field(page, "Name"), "Ana Perez");
  await type(field(page, "Organization"), "Northwind Clinic");
  await click(button(page, "Add"));
  await click(button(page, "Add anyway"));
  expect(api.add).toHaveBeenCalledWith({ name: "Ana Perez", organization: "Northwind Clinic", role: null, kind: null, email: null, phone: null, link: null, notes: null });
  expect(push).toHaveBeenLastCalledWith("/tabs/contacts/new1");
});

it("someone new is added straight away", async () => {
  api.add.mockResolvedValue(saved);
  const page = await render(createElement(ContactsScreen));
  await click(button(page, "Add contact"));
  await type(field(page, "Name"), "Dana Wu");
  await type(field(page, "Organization"), "Northwind Clinic");
  await click(button(page, "Add"));
  expect(api.add).toHaveBeenCalledTimes(1);
});

it("the page: details, private notes, follow-up, conversations and linked jobs", async () => {
  const page = await render(createElement(ContactPage, { id: "c1" }));
  const sections = [...page.querySelectorAll("details[aria-label]")].map((e) => e.getAttribute("aria-label"));
  expect(sections).toEqual(["Details", "Notes", "Follow-up", "Conversations", "Jobs"]);
  expect(page.textContent).toContain("Prefers mornings. Private.");
  expect(page.textContent).toContain("Dec 3, 2026 · Call");
  expect(page.textContent).toContain("About Charge Nurse, Northwind Clinic");
  expect(page.querySelector('a[href="/tabs/applications/a1"]')?.textContent).toBe("Charge Nurse, Northwind Clinic");
});

const folds = (page: HTMLElement) => [...page.querySelectorAll<HTMLDetailsElement>("details.fold")].map((d) => ({
  title: d.querySelector(".fold-title")!.textContent,
  summary: d.querySelector(".fold-summary")!.textContent,
  open: d.open,
}));

it("each section is a fold whose closed row says what's in it; an overdue follow-up opens its own", async () => {
  const page = await render(createElement(ContactPage, { id: "c1" }));
  expect(folds(page)).toEqual([
    { title: "Details", summary: "Recruiter · Northwind Clinic", open: false },
    { title: "Notes", summary: "Prefers mornings. Private.", open: false },
    { title: "Follow-up", summary: "Send portfolio link · Overdue, Dec 20", open: true },
    { title: "Conversations", summary: "1 logged · last Dec 3", open: false },
    { title: "Jobs", summary: "Charge Nurse, Northwind Clinic", open: false },
  ]);
  // Nothing interactive on a closed row: every action is inside its fold.
  expect(page.querySelectorAll("summary button, summary a, summary input")).toHaveLength(0);
  const body = (title: string) => [...page.querySelectorAll("details.fold")].find((d) => d.querySelector(".fold-title")!.textContent === title)!;
  expect(button(body("Conversations"), "Log conversation")).toBeTruthy();
  expect(button(body("Jobs"), "Link a job")).toBeTruthy();
  expect(button(body("Follow-up"), "Change")).toBeTruthy();
});

it("a follow-up due later stays closed; an empty contact's folds say so in a word and hold only their buttons", async () => {
  loads.one.mockResolvedValue({ status: "ready", data: { ...DETAIL, followUp: { ...DETAIL.followUp!, due: "2026-12-30" } } });
  let page = await render(createElement(ContactPage, { id: "c1" }));
  expect(folds(page)[2]).toEqual({ title: "Follow-up", summary: "Send portfolio link · Due Dec 30", open: false });
  await cleanup!();

  loads.one.mockResolvedValue({ status: "ready", data: { ...LIST[1], interactions: [], opportunities: [] } });
  page = await render(createElement(ContactPage, { id: "c2" }));
  expect(folds(page)).toEqual([
    { title: "Details", summary: "None added", open: false },
    { title: "Notes", summary: "None", open: false },
    { title: "Follow-up", summary: "None set", open: false },
    { title: "Conversations", summary: "None logged", open: false },
    { title: "Jobs", summary: "None linked", open: false },
  ]);
  expect(page.textContent).not.toMatch(/None logged\.|Not linked to any job|None set\./);
});

it("Done completes the follow-up and records no conversation by itself", async () => {
  api.completeFollowUp.mockResolvedValue({ status: "saved" });
  const page = await render(createElement(ContactPage, { id: "c1" }));
  await click(button(page.querySelector('details[aria-label="Follow-up"]')!, "Done"));
  expect(api.completeFollowUp).toHaveBeenCalledWith(LIST[0].followUp);
  expect(api.addInteraction).not.toHaveBeenCalled();
});

it("after Done, the offer can be declined or taken", async () => {
  api.completeFollowUp.mockImplementation(async () => {
    loads.one.mockResolvedValue({ status: "ready", data: { ...DETAIL, followUp: null } });
    return { status: "saved" };
  });
  api.addInteraction.mockResolvedValue(saved);
  // A page whose reload sees the completed follow-up: re-render with the new data.
  const { useState } = await import("react");
  let setDetail: (d: ContactDetail) => void = () => {};
  const { FollowUpSection } = await import("@/components/contacts/FollowUpSection");
  function Host() {
    const [d, set] = useState(DETAIL);
    setDetail = set;
    return createElement(FollowUpSection, { contactId: "c1", followUp: d.followUp, jobs: d.opportunities });
  }
  const page = await render(createElement(Host));
  await click(button(page, "Done"));
  await act(async () => setDetail({ ...DETAIL, followUp: null }));
  expect(page.textContent).toContain("Done. Log it as a conversation?");
  // The overdue follow-up opened the fold; clearing it mustn't close the fold over the offer.
  expect(page.querySelector("details")!.open).toBe(true);
  expect(api.addInteraction).not.toHaveBeenCalled();

  await click(button(page, "Log it"));
  expect((field(page, "Summary (optional)") as unknown as HTMLTextAreaElement).value).toBe("Send portfolio link");
  await click(button(page, "Save"));
  expect(api.addInteraction).toHaveBeenCalledWith("c1", { occurredOn: "2026-12-24", kind: "message_sent", summary: "Send portfolio link", recordId: null });
});

it("Remove says the open follow-up is dismissed too and Undo brings both back, then removes and leaves", async () => {
  api.remove.mockResolvedValue(saved);
  const page = await render(createElement(ContactPage, { id: "c1" }));
  await click(button(page, "Remove"));
  const sheet = page.querySelector('[role="dialog"]')!;
  expect(sheet.textContent).toContain("Their open follow-up is dismissed from Reminders too. Undo brings both back.");
  expect(api.remove).not.toHaveBeenCalled();
  await click(button(sheet, "Remove"));
  await act(async () => new Promise((r) => setTimeout(r, 0)));
  expect(api.remove).toHaveBeenCalledWith("c1");
  expect(push).toHaveBeenCalledWith("/tabs/contacts");
});

it("Archive says what stays, including the follow-up on Reminders", async () => {
  api.archive.mockResolvedValue(saved);
  const page = await render(createElement(ContactPage, { id: "c1" }));
  await click(button(page, "Archive"));
  const sheet = page.querySelector('[role="dialog"]')!;
  expect(sheet.textContent).toContain("Their notes, conversations and job links stay, and their follow-up stays on Reminders.");
  await click(button(sheet, "Archive"));
  expect(api.archive).toHaveBeenCalledWith("c1");
});
