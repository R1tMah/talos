// The Contacts screens' rules (components/contacts/**): which rows the list shows, what a row
// and the page say, what the add sheet sends, the job picker's choices, and where the Contacts
// card sits.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Contact, ContactListItem, LinkedOpportunity } from "@/lib/contacts/Contact";
import { contactFieldsFrom } from "@/lib/contacts/contactFieldsFrom";
import { contactLinkHref } from "@/lib/contacts/contactLinkHref";
import { contactSubtitle } from "@/lib/contacts/contactSubtitle";
import { contactWriteProblem } from "@/lib/contacts/contactWriteProblem";
import { filterContacts } from "@/lib/contacts/filterContacts";
import { followUpDue } from "@/lib/contacts/followUpDue";
import { jobForOpportunity } from "@/lib/contacts/jobForOpportunity";
import { jobName } from "@/lib/contacts/jobName";
import { lastContactText } from "@/lib/contacts/lastContactText";
import type { OpportunityChoice } from "@/lib/contacts/OpportunityChoice";
import { opportunityChoices } from "@/lib/contacts/opportunityChoices";
import { GROUPABLE_CARDS } from "@/lib/groupableCards";
import { SEEDS } from "@/lib/SEEDS";
import { EXPORTS } from "@/lib/exports";

const ROOT = new URL("../../", import.meta.url).pathname;

const contact = (o: Partial<Contact> = {}): Contact => ({
  id: "c1", name: "Ana Pérez", organization: null, role: null, kind: null, email: null, phone: null, link: null, notes: null,
  reminderId: null, archived: false, created: "2026-12-01T00:00:00Z", updated: "2026-12-01T00:00:00Z", ...o,
});
const item = (o: Partial<Contact> = {}): ContactListItem => ({ contact: contact(o), lastContactOn: null, followUp: null });
const job = (o: Partial<LinkedOpportunity> = {}): LinkedOpportunity => ({
  linkId: "l1", relationship: null, opportunityId: "o1", organization: "Northwind", role: "Charge Nurse", stage: "applied",
  applicationId: "a1", toApplyId: "t1", ...o,
});
const choice = (o: Partial<OpportunityChoice> = {}): OpportunityChoice => ({
  opportunityId: "o1", recordId: "a1", organization: "Northwind", role: "Charge Nurse", stage: "applied", capturedOn: "2026-12-01", ...o,
});

describe("filterContacts", () => {
  const items = [
    item({ id: "a", name: "Ana Pérez", organization: "Northwind Clinic" }),
    item({ id: "b", name: "Ben Ode", role: "Recruiter", notes: "Met at the spring fair" }),
    item({ id: "c", name: "Cleo Ray", organization: "Northwind Clinic", archived: true }),
  ];
  const ids = (x: ContactListItem[]) => x.map((i) => i.contact.id);

  it("Current hides archived contacts and Archived shows only them, in the order given", () => {
    expect(ids(filterContacts(items, "", "current"))).toEqual(["a", "b"]);
    expect(ids(filterContacts(items, "", "archived"))).toEqual(["c"]);
  });

  it("searches name, organization, role and notes, accents and case ignored, within the view", () => {
    expect(ids(filterContacts(items, "northwind", "current"))).toEqual(["a"]);
    expect(ids(filterContacts(items, "northwind", "archived"))).toEqual(["c"]);
    expect(ids(filterContacts(items, "perez", "current"))).toEqual(["a"]);
    expect(ids(filterContacts(items, "RECRUITER", "current"))).toEqual(["b"]);
    expect(ids(filterContacts(items, "spring fair", "current"))).toEqual(["b"]);
    expect(ids(filterContacts(items, "spring nurse", "current"))).toEqual([]);
  });
});

describe("what a row and the page say", () => {
  it("subtitle: role and organization, either alone, or nothing", () => {
    expect(contactSubtitle({ role: "Recruiter", organization: "Northwind" })).toBe("Recruiter · Northwind");
    expect(contactSubtitle({ role: null, organization: "Northwind" })).toBe("Northwind");
    expect(contactSubtitle({ role: null, organization: null })).toBe("");
  });

  it("last contact: the date with its year, or that none is logged", () => {
    expect(lastContactText("2026-12-03")).toBe("Last contact Dec 3, 2026");
    expect(lastContactText(null)).toBe("No conversations logged");
  });

  it("follow-up due: as Reminders words it, overdue plainly, no count of days", () => {
    expect(followUpDue("2026-12-24", "2026-12-24")).toBe("Due today");
    expect(followUpDue("2026-12-30", "2026-12-24")).toBe("Due Dec 30");
    expect(followUpDue("2026-12-20", "2026-12-24")).toBe("Overdue, Dec 20");
    expect(followUpDue(null, "2026-12-24")).toBe("No date");
  });

  it("job name: role and organization, or Untitled job", () => {
    expect(jobName({ role: "Charge Nurse", organization: "Northwind" })).toBe("Charge Nurse, Northwind");
    expect(jobName({ role: " ", organization: "Northwind" })).toBe("Northwind");
    expect(jobName({ role: "", organization: "" })).toBe("Untitled job");
  });

  it("link: bare sites open over https; other schemes aren't linked", () => {
    expect(contactLinkHref("linkedin.com/in/ana")).toBe("https://linkedin.com/in/ana");
    expect(contactLinkHref("http://example.org")).toBe("http://example.org");
    expect(contactLinkHref("HTTPS://example.org")).toBe("HTTPS://example.org");
    expect(contactLinkHref("javascript:alert(1)")).toBeNull();
    expect(contactLinkHref("mailto:a@b.co")).toBeNull();
  });

  it("a failed write says why, never naming anyone", () => {
    expect(contactWriteProblem({ status: "invalid", detail: "That email doesn’t look right." })).toBe("That email doesn’t look right.");
    expect(contactWriteProblem({ status: "not_found" })).toBe("That was removed meanwhile.");
    expect(contactWriteProblem({ status: "already_linked", row: null })).toBe("Already linked to that job.");
    expect(contactWriteProblem({ status: "failed" })).toBe("Couldn’t save. Try again.");
  });
});

describe("contactFieldsFrom", () => {
  it("trims short fields, blanks become none, notes kept exactly as typed", () => {
    const f = contactFieldsFrom({ name: "  Ana ", organization: " ", role: " Recruiter ", kind: "", email: " a@b.co ", phone: "", link: "", notes: "  line one\n\n  line two  " });
    expect(f).toEqual({ name: "Ana", organization: null, role: "Recruiter", kind: null, email: "a@b.co", phone: null, link: null, notes: "  line one\n\n  line two  " });
    expect(contactFieldsFrom({ name: "A", organization: "", role: "", kind: "referral", email: "", phone: "", link: "", notes: " \n " })).toMatchObject({ kind: "referral", notes: null });
  });
});

describe("linked jobs", () => {
  it("a conversation finds its job by any of the job's ids", () => {
    const jobs = [job(), job({ linkId: "l2", opportunityId: "o2", applicationId: null, toApplyId: "t2" })];
    expect(jobForOpportunity("o1", jobs)?.linkId).toBe("l1");
    expect(jobForOpportunity("a1", jobs)?.linkId).toBe("l1");
    expect(jobForOpportunity("t2", jobs)?.linkId).toBe("l2");
    expect(jobForOpportunity("zzz", jobs)).toBeUndefined();
    expect(jobForOpportunity(null, jobs)).toBeUndefined();
  });

  it("the picker leaves out jobs already linked, searches organization and role, newest first", () => {
    const jobs = [
      choice({ opportunityId: "o1", capturedOn: "2026-11-01" }),
      choice({ opportunityId: "o2", organization: "Contoso", role: "Analyst", capturedOn: "2026-12-10" }),
      choice({ opportunityId: "o3", organization: "Fabrikam", role: "Nurse educator", capturedOn: "2026-12-05" }),
    ];
    expect(opportunityChoices(jobs, new Set(), "").map((j) => j.opportunityId)).toEqual(["o2", "o3", "o1"]);
    expect(opportunityChoices(jobs, new Set(["o2"]), "").map((j) => j.opportunityId)).toEqual(["o3", "o1"]);
    expect(opportunityChoices(jobs, new Set(), "nurse").map((j) => j.opportunityId)).toEqual(["o3", "o1"]);
    expect(opportunityChoices(jobs, new Set(), "contoso analyst").map((j) => j.opportunityId)).toEqual(["o2"]);
  });
});

describe("the Contacts card", () => {
  it("follows Applications, sits in Recruiting just before Documents, and opens inside a group", () => {
    const ids = GROUPABLE_CARDS.map((c) => c.id as string);
    expect(GROUPABLE_CARDS.find((c) => c.id === "contacts")).toMatchObject({ follows: "applications", href: "/tabs/contacts" });
    expect(ids.indexOf("contacts")).toBe(ids.indexOf("documents") - 1);
    const recruiting = SEEDS.find((g) => g.name === "Recruiting")!.members;
    expect(recruiting.indexOf("contacts")).toBe(recruiting.indexOf("documents") - 1);
    expect(readFileSync(`${ROOT}app/tabs/group/[id]/GroupMember.tsx`, "utf8")).toContain('case "contacts": return <ContactsScreen />;');
  });

  it("the screen has the Export button, so the export isn't Settings-only", () => {
    expect(EXPORTS.find((e) => e.key === "contacts")?.settingsOnly).toBeUndefined();
    expect(readFileSync(`${ROOT}components/contacts/ContactsScreen.tsx`, "utf8")).toContain('<ExportButton tab="contacts" />');
  });

  it("list rows never show notes", () => {
    expect(readFileSync(`${ROOT}components/contacts/ContactRow.tsx`, "utf8")).not.toMatch(/\.notes\b/);
  });
});
