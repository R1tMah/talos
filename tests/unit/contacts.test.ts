// Contacts' data layer (lib/contacts/): search, duplicates, last contact, follow-up, row shapes,
// write results and their Undo toasts, the loaders against a fake client (ready, unavailable,
// failed, links that stop resolving), and static checks against the migration
// (20261224220000_contacts.sql). The database side is in scripts/check-contacts.mjs and
// tests/db/contacts.sql.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

const undo = vi.hoisted(() => ({ announceWrite: vi.fn(), dataChanged: vi.fn() }));
vi.mock("@/lib/undo", () => ({ ...undo, useDataChanged: () => {}, showToast: () => {}, revertAll: () => {} }));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => { throw new Error("pass a client"); } }));

const { describeRow } = await import("@/lib/actionText");
const { CONTACT_KINDS } = await import("@/lib/contacts/CONTACT_KINDS");
const { INTERACTION_KINDS } = await import("@/lib/contacts/INTERACTION_KINDS");
const { contactFrom } = await import("@/lib/contacts/contactFrom");
const { contactLinkFrom } = await import("@/lib/contacts/contactLinkFrom");
const { contactsApi } = await import("@/lib/contacts/contactsApi");
const { findDuplicateContacts } = await import("@/lib/contacts/findDuplicateContacts");
const { foldText } = await import("@/lib/contacts/foldText");
const { followUpFrom } = await import("@/lib/contacts/followUpFrom");
const { interactionFrom } = await import("@/lib/contacts/interactionFrom");
const { lastContactOn } = await import("@/lib/contacts/lastContactOn");
const { loadContact } = await import("@/lib/contacts/loadContact");
const { loadContactOpportunities } = await import("@/lib/contacts/loadContactOpportunities");
const { loadContacts } = await import("@/lib/contacts/loadContacts");
const { loadOpportunityContacts } = await import("@/lib/contacts/loadOpportunityContacts");
const { parseContactWrite } = await import("@/lib/contacts/parseContactWrite");
const { searchContacts } = await import("@/lib/contacts/searchContacts");
type Contact = import("@/lib/contacts/Contact").Contact;

const ROOT = new URL("../../", import.meta.url).pathname;
const migration = readFileSync(`${ROOT}supabase/migrations/20261224220000_contacts.sql`, "utf8");
type Tables = Database["public"]["Tables"];

const contactRow = (id: string, name: string, more: Partial<Tables["contacts"]["Row"]> = {}): Tables["contacts"]["Row"] => ({
  id, user_id: "u", name, organization: null, role: null, kind: null, email: null, phone: null, link: null, notes: null, reminder_id: null,
  archived_at: null, deleted_at: null, created_at: "2026-12-01T10:00:00Z", updated_at: "2026-12-01T10:00:00Z", ...more,
});
const contact = (id: string, name: string, more: Partial<Tables["contacts"]["Row"]> = {}) => contactFrom(contactRow(id, name, more));
const interaction = (id: string, contactId: string, day: string, more: Partial<Tables["contact_interactions"]["Row"]> = {}): Tables["contact_interactions"]["Row"] => ({
  id, user_id: "u", contact_id: contactId, occurred_on: day, kind: "call", summary: null, opportunity_id: null,
  created_at: `${day}T10:00:00Z`, updated_at: `${day}T10:00:00Z`, deleted_at: null, ...more,
});
const link = (id: string, contactId: string, opp: string, more: Partial<Tables["contact_opportunities"]["Row"]> = {}): Tables["contact_opportunities"]["Row"] => ({
  id, user_id: "u", contact_id: contactId, opportunity_id: opp, relationship: null, created_at: "2026-12-01T10:00:00Z",
  updated_at: "2026-12-01T10:00:00Z", deleted_at: null, ...more,
});
const reminder = (id: string, more: Record<string, unknown> = {}) => ({ id, body: `do ${id}`, due_date: null, surface_date: null, done_at: null, deleted_at: null, ...more });

/**
 * A client whose tables hold `tables` and whose rpcs answer from `rpcs`. eq, is(null), in and gt
 * filter; order and limit are left to the rows' given order. `missing` tables and functions answer
 * as PostgREST does when a migration isn't applied.
 */
function fakeDb(tables: Record<string, Record<string, unknown>[]>, rpcs: Record<string, (args: Record<string, unknown>) => unknown> = {}, opts: { missing?: string[]; failing?: string[] } = {}) {
  const answer = (name: string, data: unknown, code: string) =>
    opts.missing?.includes(name) ? { data: null, error: { code, message: "missing" } }
      : opts.failing?.includes(name) ? { data: null, error: { code: "XX000", message: "boom" } }
        : { data, error: null };
  const db = {
    from(table: string) {
      const filters: ((r: Record<string, unknown>) => boolean)[] = [];
      let single = false;
      const b: Record<string, unknown> = {};
      b.select = () => b;
      b.order = () => b;
      b.limit = () => b;
      b.eq = (c: string, v: unknown) => (filters.push((r) => r[c] === v), b);
      b.is = (c: string, v: unknown) => (filters.push((r) => (v === null ? r[c] == null : r[c] === v)), b);
      b.in = (c: string, v: unknown[]) => (filters.push((r) => v.includes(r[c])), b);
      b.gt = (c: string, v: unknown) => (filters.push((r) => String(r[c]) > String(v)), b);
      b.maybeSingle = () => ((single = true), b);
      b.then = (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => {
        const rows = (tables[table] ?? []).filter((r) => filters.every((f) => f(r)));
        return Promise.resolve(answer(table, single ? rows[0] ?? null : rows, "PGRST205")).then(ok, bad);
      };
      return b;
    },
    rpc: async (fn: string, args: Record<string, unknown>) => answer(fn, rpcs[fn]?.(args) ?? null, "PGRST202"),
  };
  return db as unknown as SupabaseClient<Database>;
}

beforeEach(() => {
  undo.announceWrite.mockClear();
  undo.dataChanged.mockClear();
});

describe("words and shapes", () => {
  it("the kinds mirror the migration's checks, in picker order", () => {
    const contactCheck = migration.match(/kind text check \(kind in \(([^)]*)\)\)/)![1];
    expect(CONTACT_KINDS.map((k) => `'${k.key}'`).join(", ")).toBe(contactCheck);
    const interactionCheck = migration.match(/kind text not null check \(kind in \(([^)]*)\)\)/)![1];
    expect(INTERACTION_KINDS.map((k) => `'${k.key}'`).join(", ")).toBe(interactionCheck);
    expect(new Set(CONTACT_KINDS.map((k) => k.label)).size).toBe(CONTACT_KINDS.length);
  });

  it("maps rows: archived as a flag, the follow-up id kept as stored", () => {
    const c = contactFrom(contactRow("c1", "Sam", { archived_at: "2026-12-02T00:00:00Z", reminder_id: "r1", kind: "alumni" }));
    expect(c).toMatchObject({ id: "c1", name: "Sam", archived: true, reminderId: "r1", kind: "alumni" });
    expect(contactFrom(contactRow("c2", "Jo")).archived).toBe(false);
    expect(interactionFrom(interaction("i1", "c1", "2026-12-03", { opportunity_id: "o1", kind: "coffee_chat" })))
      .toEqual({ id: "i1", contactId: "c1", occurredOn: "2026-12-03", kind: "coffee_chat", summary: null, opportunityId: "o1", created: "2026-12-03T10:00:00Z" });
    expect(contactLinkFrom(link("l1", "c1", "o1", { relationship: "referred me" }))).toMatchObject({ id: "l1", opportunityId: "o1", relationship: "referred me" });
  });
});

describe("derivations", () => {
  it("last contact is the latest date, whatever the order; none without interactions", () => {
    expect(lastContactOn([{ occurredOn: "2026-12-03" }, { occurredOn: "2026-12-10" }, { occurredOn: "2026-11-30" }])).toBe("2026-12-10");
    expect(lastContactOn([])).toBeNull();
  });

  it("the follow-up is the reminder only while open", () => {
    const map = new Map([
      ["open", reminder("open", { due_date: "2026-12-30", surface_date: "2026-12-20" })],
      ["done", reminder("done", { done_at: "2026-12-05T00:00:00Z" })],
      ["gone", reminder("gone", { deleted_at: "2026-12-05T00:00:00Z" })],
    ]);
    expect(followUpFrom("open", map)).toEqual({ id: "open", body: "do open", due: "2026-12-30", surface: "2026-12-20" });
    expect(followUpFrom("done", map)).toBeNull();
    expect(followUpFrom("gone", map)).toBeNull();
    expect(followUpFrom("unknown", map)).toBeNull();
    expect(followUpFrom(null, map)).toBeNull();
  });
});

describe("search", () => {
  const people = [
    contact("1", "José Núñez", { organization: "Clínica Sur", role: "Nurse manager" }),
    contact("2", "Sam Rivera", { organization: "Acme", notes: "Met at the career fair" }),
    contact("3", "Ana Lee", { role: "Teacher" }),
  ];

  it("ignores accents, case and spacing, and needs every word", () => {
    expect(foldText("  José   NÚÑEZ ")).toBe("jose nunez");
    expect(searchContacts(people, "jose").map((c) => c.id)).toEqual(["1"]);
    expect(searchContacts(people, "CLINICA nurse").map((c) => c.id)).toEqual(["1"]);
    expect(searchContacts(people, "clinica teacher")).toEqual([]);
  });

  it("looks in name, organization, role and notes; blank keeps all in order", () => {
    expect(searchContacts(people, "career").map((c) => c.id)).toEqual(["2"]);
    expect(searchContacts(people, "acme").map((c) => c.id)).toEqual(["2"]);
    expect(searchContacts(people, "teacher").map((c) => c.id)).toEqual(["3"]);
    expect(searchContacts(people, "  ").map((c) => c.id)).toEqual(["1", "2", "3"]);
  });

  it("searches list items through an accessor", () => {
    const items = people.map((c) => ({ contact: c, lastContactOn: null, followUp: null }));
    expect(searchContacts(items, "lee", (i) => i.contact).map((i) => i.contact.id)).toEqual(["3"]);
  });
});

describe("duplicates", () => {
  const people: Contact[] = [
    contact("name-only", "Sam Rivera"),
    contact("other-org", "Sam Rivera", { organization: "Globex" }),
    contact("same-org", "sam  rivera", { organization: "ACME" }),
    contact("email", "Samuel R.", { email: "SAM@acme.test" }),
    contact("accent", "Zoë Park", { archived_at: "2026-12-01T00:00:00Z" }),
  ];

  it("same email first, then same name and organization, then same name; a different organization isn't a match", () => {
    const out = findDuplicateContacts({ name: "Sam Rivera", organization: "Acme", email: "sam@acme.test " }, people);
    expect(out.map((d) => d.contact.id)).toEqual(["email", "same-org", "name-only"]);
    expect(out[0]).toMatchObject({ sameEmail: true, sameName: false });
    expect(out[1]).toMatchObject({ sameName: true, sameOrganization: true });
  });

  it("with no organization typed, every same-name contact is offered", () => {
    expect(findDuplicateContacts({ name: "Sam Rivera" }, people).map((d) => d.contact.id)).toEqual(["name-only", "other-org", "same-org"]);
  });

  it("accents are ignored and archived contacts are included; a blank name matches nothing", () => {
    expect(findDuplicateContacts({ name: "zoe park" }, people).map((d) => d.contact.id)).toEqual(["accent"]);
    expect(findDuplicateContacts({ name: "  " }, people)).toEqual([]);
  });
});

describe("write results", () => {
  it("parses every status", () => {
    expect(parseContactWrite({ data: { status: "saved", row: { id: "c" }, action_id: "a2", action_ids: ["a1", "a2"] }, error: null }))
      .toEqual({ status: "saved", row: { id: "c" }, reminder: null, actionId: "a2", actionIds: ["a1", "a2"] });
    expect(parseContactWrite({ data: { status: "saved", row: { id: "c" }, action_id: null, action_ids: [] }, error: null })).toMatchObject({ actionId: null, actionIds: [] });
    expect(parseContactWrite({ data: { status: "already_linked", row: { id: "l" } }, error: null })).toEqual({ status: "already_linked", row: { id: "l" } });
    expect(parseContactWrite({ data: { status: "invalid", detail: "A name is required." }, error: null })).toEqual({ status: "invalid", detail: "A name is required." });
    expect(parseContactWrite({ data: { status: "not_found" }, error: null })).toEqual({ status: "not_found" });
    expect(parseContactWrite({ data: null, error: { code: "PGRST202" } })).toEqual({ status: "unavailable" });
    expect(parseContactWrite({ data: null, error: { code: "XX000" } })).toEqual({ status: "failed" });
    expect(parseContactWrite({ data: { status: "weird" }, error: null })).toEqual({ status: "failed" });
  });

  it("a saved change gets one Undo toast for every action it wrote, and screens reload", async () => {
    const db = fakeDb({}, { remove_contact: () => ({ status: "saved", row: { id: "c", deleted_at: "x" }, action_id: "a2", action_ids: ["a1", "a2"] }) });
    const w = await contactsApi.remove("c", db);
    expect(w.status).toBe("saved");
    expect(undo.announceWrite).toHaveBeenCalledWith("contacts", { row: { id: "c", deleted_at: "x" }, action_id: "a2", action_ids: ["a1", "a2"] });
    expect(undo.dataChanged).toHaveBeenCalledTimes(1);
  });

  it("a follow-up's toast names the reminder, not the contact", async () => {
    const db = fakeDb({}, {
      set_contact_follow_up: (a) => ({ status: "saved", row: { id: a.p_contact_id }, reminder: { id: "r", body: a.p_body }, action_id: "a2", action_ids: ["a1", "a2"] }),
    });
    await contactsApi.setFollowUp("c", "Send thank-you", null, "2026-12-24", db);
    expect(undo.announceWrite).toHaveBeenCalledWith("reminders", { row: { id: "r", body: "Send thank-you" }, action_id: "a2", action_ids: ["a1", "a2"] });
  });

  it("nothing changed, already linked, refused: no toast", async () => {
    const db = fakeDb({}, {
      update_contact: () => ({ status: "saved", row: { id: "c" }, action_id: null, action_ids: [] }),
      link_contact_opportunity: () => ({ status: "already_linked", row: { id: "l" } }),
      add_contact: () => ({ status: "invalid", detail: "A name is required." }),
    });
    expect((await contactsApi.update("c", { name: "Sam" }, db)).status).toBe("saved");
    expect((await contactsApi.link("c", "job", null, db)).status).toBe("already_linked");
    expect(await contactsApi.add({ name: "" }, db)).toEqual({ status: "invalid", detail: "A name is required." });
    expect(undo.announceWrite).not.toHaveBeenCalled();
    expect(undo.dataChanged).not.toHaveBeenCalled();
  });

  it("sends blanks as null and every edit field", async () => {
    const seen: Record<string, unknown>[] = [];
    const db = fakeDb({}, { update_contact: (a) => (seen.push(a), { status: "saved", row: {}, action_id: null }) });
    await contactsApi.update("c", { name: "Sam", organization: "Acme" }, db);
    expect(seen[0]).toEqual({ p_contact_id: "c", p_name: "Sam", p_organization: "Acme", p_role: null, p_kind: null, p_email: null, p_phone: null, p_link: null, p_notes: null });
  });
});

describe("loaders", () => {
  const tables = () => ({
    contacts: [
      contactRow("c2", "Zoë Park", { archived_at: "2026-12-02T00:00:00Z" }),
      contactRow("c1", "anna", { reminder_id: "r-open" }),
      contactRow("c3", "Bea", { reminder_id: "r-done" }),
      contactRow("gone", "Removed", { deleted_at: "2026-12-02T00:00:00Z" }),
    ],
    contact_interactions: [
      interaction("i1", "c1", "2026-12-03"),
      interaction("i2", "c1", "2026-12-09"),
      interaction("i3", "c1", "2026-12-20", { deleted_at: "2026-12-21T00:00:00Z" }),
      interaction("i4", "c3", "2026-11-01"),
    ],
    reminders: [reminder("r-open", { due_date: "2026-12-30" }), reminder("r-done", { done_at: "2026-12-10T00:00:00Z" })],
    contact_opportunities: [
      link("l-saved", "c1", "saved-1", { relationship: "recruiter" }),
      link("l-removed-job", "c1", "app-gone"),
      link("l-unlinked", "c1", "app-2", { deleted_at: "2026-12-05T00:00:00Z" }),
    ],
    opportunities_v1: [{ id: "saved-1", organization: "Acme", role: "Nurse", stage: "applied", application_id: "app-1", to_apply_id: "saved-1" }],
  });
  const rpcs = {
    // saved-1 was applied for (still resolves to itself); app-gone's application was removed: it
    // still resolves, but opportunities_v1 no longer has it.
    resolve_opportunity_ids: (a: Record<string, unknown>) => (a.p_ids as string[]).map((id) => ({ stored_id: id, opportunity_id: id })),
    list_opportunity_contacts: () => [link("l-saved", "c1", "saved-1"), link("l-arch", "c2", "saved-1"), link("l-gone", "gone", "saved-1")],
  };

  it("the list: not removed, by name accents and case ignored, archived flagged, with last contact and open follow-up", async () => {
    const out = await loadContacts(fakeDb(tables(), rpcs));
    if (out.status !== "ready") throw new Error(out.status);
    expect(out.data.map((i) => [i.contact.id, i.contact.archived, i.lastContactOn, i.followUp?.id ?? null])).toEqual([
      ["c1", false, "2026-12-09", "r-open"],
      ["c3", false, "2026-11-01", null],
      ["c2", true, null, null],
    ]);
  });

  it("unavailable without the migration, failed (naming the table) when a read fails", async () => {
    expect(await loadContacts(fakeDb(tables(), rpcs, { missing: ["contacts"] }))).toEqual({ status: "unavailable" });
    expect(await loadContacts(fakeDb(tables(), rpcs, { failing: ["reminders"] }))).toEqual({ status: "failed", reason: "Couldn't read reminders." });
    expect(await loadOpportunityContacts("x", fakeDb(tables(), rpcs, { missing: ["list_opportunity_contacts"] }))).toEqual({ status: "unavailable" });
    // A job page hides the section rather than showing a failure when only part of the migration is there.
    expect(await loadOpportunityContacts("app-1", fakeDb(tables(), rpcs, { missing: ["contact_interactions"] }))).toEqual({ status: "unavailable" });
    expect(await loadOpportunityContacts("app-1", fakeDb(tables(), rpcs, { missing: ["contacts"] }))).toEqual({ status: "unavailable" });
    expect(await loadOpportunityContacts("app-1", fakeDb(tables(), rpcs, { failing: ["contact_interactions"] }))).toEqual({ status: "failed", reason: "Couldn't read contact_interactions." });
    expect(await loadContactOpportunities("c1", fakeDb(tables(), rpcs, { missing: ["contact_opportunities"] }))).toEqual({ status: "unavailable" });
  });

  it("a contact's jobs: live links only, resolved, links to a removed job left out", async () => {
    const out = await loadContactOpportunities("c1", fakeDb(tables(), rpcs));
    expect(out).toEqual({
      status: "ready",
      data: [{ linkId: "l-saved", relationship: "recruiter", opportunityId: "saved-1", organization: "Acme", role: "Nurse", stage: "applied", applicationId: "app-1", toApplyId: "saved-1" }],
    });
  });

  it("a link stored under an absorbed to-apply id shows as the opportunity it resolves to", async () => {
    const t = tables();
    t.contact_opportunities = [link("l-old", "c1", "saved-2")];
    const db = fakeDb(t, { ...rpcs, resolve_opportunity_ids: () => [{ stored_id: "saved-2", opportunity_id: "saved-1" }] });
    const out = await loadContactOpportunities("c1", db);
    expect(out.status === "ready" && out.data.map((o) => [o.linkId, o.opportunityId])).toEqual([["l-old", "saved-1"]]);
  });

  it("one contact's page: newest interactions first, last contact, follow-up; removed is not_found", async () => {
    const t = tables();
    t.contact_interactions = [interaction("i2", "c1", "2026-12-09"), interaction("i1", "c1", "2026-12-03")];
    const out = await loadContact("c1", fakeDb(t, rpcs));
    if (out.status !== "ready") throw new Error(out.status);
    expect(out.data.interactions.map((i) => i.id)).toEqual(["i2", "i1"]);
    expect(out.data.lastContactOn).toBe("2026-12-09");
    expect(out.data.followUp?.id).toBe("r-open");
    expect(out.data.opportunities.map((o) => o.linkId)).toEqual(["l-saved"]);
    expect(await loadContact("gone", fakeDb(t, rpcs))).toEqual({ status: "not_found" });
  });

  it("a job's contacts: archived included and flagged, removed left out", async () => {
    const out = await loadOpportunityContacts("app-1", fakeDb(tables(), rpcs));
    if (out.status !== "ready") throw new Error(out.status);
    expect(out.data.map((c) => [c.linkId, c.contact.id, c.contact.archived, c.lastContactOn, c.followUp?.id ?? null])).toEqual([
      ["l-saved", "c1", false, "2026-12-09", "r-open"],
      ["l-arch", "c2", true, null, null],
    ]);
  });
});

describe("privacy and contract", () => {
  const files = (dir: string): string[] =>
    readdirSync(join(ROOT, dir)).flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? files(join(dir, f)) : /\.tsx?$/.test(f) ? [join(dir, f)] : []));

  it("no chat, MCP, connector, review packet or weekly email code reads contacts", () => {
    const ai = [...files("lib/chat"), ...files("lib/agent"), ...files("lib/connector"), ...files("app/api/mcp"), ...files("app/api/chat"),
      ...files("app/api/email"), ...files("lib/email"), "lib/reviewPacket.ts"];
    expect(ai.length).toBeGreaterThan(5);
    const hits = ai.filter((f) => /\b(contacts|contact_opportunities|contact_interactions|list_opportunity_contacts)\b|lib\/contacts\//.test(readFileSync(join(ROOT, f), "utf8")));
    expect(hits).toEqual([]);
  });

  it("describes contact actions by kind only, never a name, note or summary", () => {
    expect(describeRow("contacts", { name: "Sam Rivera", notes: "private" })).toBe("contact");
    expect(describeRow("contact_opportunities", { relationship: "referred me" })).toBe("contact's job link");
    expect(describeRow("contact_interactions", { summary: "private" })).toBe("contact conversation");
  });

  it("Undo can reach the contact tables, and the definition keeps 9E's and the library's", () => {
    const list = migration.split("create or replace function public.undoable_table")[1];
    for (const t of ["contacts", "contact_opportunities", "contact_interactions", "interview_events", "interview_event_changes", "prep_activity_types", "prep_entries", "opportunity_documents"]) {
      expect(list).toContain(`'${t}'`);
    }
  });

  it("the migration never redefines or alters reminders or its functions", () => {
    expect(migration).not.toMatch(/(create|alter|drop)\s+(or replace\s+)?(table|view|function)\s+public\.(reminders|open_reminders|add_reminder|update_reminder|complete_reminder|dismiss_reminder)\b/i);
  });

  it("the contract names every function the migration grants", () => {
    const contract = readFileSync(`${ROOT}docs/recruiting/contacts-contract.md`, "utf8");
    const granted = migration.split("grant execute on function")[1].split("to authenticated")[0];
    const fns = [...granted.matchAll(/public\.(\w+)\(/g)].map((m) => m[1]);
    expect(fns.length).toBeGreaterThan(10);
    expect(fns.filter((f) => !contract.includes(f))).toEqual([]);
  });
});
