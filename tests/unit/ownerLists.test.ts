// Application statuses and Recommendations categories as the owner's own lists: what the
// pickers and screens offer, how chat maps the owner's words onto them, and the enums chat's
// model sees. Spending categories have their own file (spendCategories.test.ts).

import { describe, expect, it } from "vitest";
import { withOwnerLists } from "@/lib/agent/withOwnerLists";
import { MODEL_TOOLS, TOOLS } from "@/lib/agent/tools";
import { appliedStatus, DEFAULT_STATUS_ROWS, shownStatuses, statusOf } from "@/lib/applicationStatuses";
import { byCategory, DEFAULT_EXPERIENCE_ROWS, type Experience } from "@/lib/experiences";
import { keyedName, liveMatch, liveNames, type ListRow } from "@/lib/ownerLists";
import { ctxFor, fakeDb } from "../helpers/fakeDb";

const row = (name: string, over: Partial<ListRow> = {}): ListRow => ({ id: name, name, key: null, removed: false, ...over });

/** Applied renamed Submitted, Rejected renamed Declined, Offer removed, and two of the owner's own (Withdrawn removed). */
const STATUSES: ListRow[] = [
  ...DEFAULT_STATUS_ROWS.map((c) =>
    c.key === "applied" ? { ...c, name: "Submitted" } : c.key === "rejected" ? { ...c, name: "Declined" } : c.key === "offer" ? { ...c, removed: true } : c),
  row("Ghosted"),
  row("Withdrawn", { removed: true }),
];

/** The starting categories with Books renamed Reading, Music removed, and Games added. */
const CATEGORIES: ListRow[] = [
  ...DEFAULT_EXPERIENCE_ROWS.map((c) => (c.name === "Books" ? { ...c, name: "Reading" } : c.name === "Music" ? { ...c, removed: true } : c)),
  row("Games"),
];

describe("a list", () => {
  it("offers the live names in order, and matches a name in any case", () => {
    expect(liveNames(STATUSES)).toEqual(["Submitted", "OA Stage", "Interview", "Declined", "Ghosted"]);
    expect(liveMatch(STATUSES, "  ghosted ")).toBe("Ghosted");
    expect(liveMatch(STATUSES, "withdrawn")).toBeNull();
    expect(liveMatch(STATUSES, 3)).toBeNull();
  });

  it("finds a starting row by key after a rename, and not once it's removed", () => {
    expect(keyedName(STATUSES, "rejected")).toBe("Declined");
    expect(keyedName(STATUSES, "offer")).toBeNull();
  });
});

describe("application statuses", () => {
  it("new applications start in the owner's name for Applied", () => {
    expect(appliedStatus(STATUSES)).toBe("Submitted");
    expect(appliedStatus(DEFAULT_STATUS_ROWS)).toBe("Applied");
  });

  it("the owner's word: their own name, or a usual word for a starting status as it's named now", () => {
    expect(statusOf("ghosted", STATUSES)).toBe("Ghosted");
    expect(statusOf("rejected", STATUSES)).toBe("Declined");
    expect(statusOf("OA", STATUSES)).toBe("OA Stage");
    expect(statusOf("applied", STATUSES)).toBe("Submitted");
  });

  it("a status the owner doesn't have live is none of theirs", () => {
    expect(statusOf("offer", STATUSES)).toBeNull();
    expect(statusOf("withdrawn", STATUSES)).toBeNull();
    expect(statusOf("final round", STATUSES)).toBeNull();
    expect(statusOf("  ", STATUSES)).toBeNull();
  });

  it("screens list the live ones in order, then any in use the list doesn't have live", () => {
    expect(shownStatuses(STATUSES, ["Ghosted", "Withdrawn", "No response", "Withdrawn"])).toEqual(
      ["Submitted", "OA Stage", "Interview", "Declined", "Ghosted", "Withdrawn", "No response"],
    );
  });
});

describe("Recommendations categories", () => {
  const item = (title: string, category: string): Experience =>
    ({ id: title, title, category, recommendedBy: null, status: "pending", createdAt: "", completedAt: null, note: null, rating: null });

  it("groups in the owner's order: a removed category keeps its place, one the list lacks comes last", () => {
    const moved = [row("Games"), ...CATEGORIES.filter((c) => c.name !== "Games")];
    const groups = byCategory([item("Japan", "Travel Experiences"), item("Blonde", "Music"), item("Zelda", "Games"), item("Odd", "Zzz"), item("Dune", "Reading")], moved);
    expect(groups.map((g) => g.category)).toEqual(["Games", "Reading", "Music", "Travel Experiences", "Zzz"]);
  });
});

describe("chat", () => {
  const ctx = (text: string) => ctxFor(text, fakeDb().db, { statuses: STATUSES, experienceCategories: CATEGORIES });
  const addApp = (input: Record<string, unknown>, text = "applied to Stripe") =>
    TOOLS.add_application.check!({ company: "Stripe", applied_days_ago: 0, resume_name: null, confidence: 0.95, position: null, ...input }, ctx(text));

  it("add_application: no status is the owner's Applied; their word maps onto their list", async () => {
    // resume_name null: the card still asks for it (optional), whatever the status.
    expect(await addApp({ status: null })).toMatchObject({ resolved: { status: "Submitted" } });
    expect(await addApp({ status: "ghosted" })).toMatchObject({ resolved: { status: "Ghosted" } });
    expect(await addApp({ status: "rejected" })).toMatchObject({ resolved: { status: "Declined" } });
  });

  it("add_application: a status that isn't theirs is asked for, from their live list", async () => {
    expect(await addApp({ status: "withdrawn" })).toMatchObject({
      status: "missing", resolved: { status: null },
      missing: expect.arrayContaining([{ name: "status", label: "Status", type: "select", options: ["Submitted", "OA Stage", "Interview", "Declined", "Ghosted"] }]),
    });
  });

  it("add_application: their renamed Applied still checks off a to-apply entry", async () => {
    const db = fakeDb({ tables: { open_application_reminders: [{ id: "rem1", company: "Stripe", position: "SWE" }] } });
    const r = await TOOLS.add_application.check!(
      { company: "Stripe", applied_days_ago: 0, resume_name: "r.pdf", confidence: 0.95, position: "SWE", status: null },
      ctxFor("applied to Stripe SWE with r.pdf", db.db, { statuses: STATUSES }),
    );
    expect(r).toMatchObject({ status: "ready", resolved: { status: "Submitted", reminder_id: "rem1" } });
    if (r.status !== "ready") throw new Error("expected ready");
    expect(r.fields).toContainEqual(["Reminder", "checked off"]);
    await TOOLS.add_application.commit(r.resolved, db.db);
    expect(db.rpcs.map((x) => x.fn)).toContain("apply_application_reminder");
  });

  it("update_application: a status that isn't theirs is refused, naming their list", async () => {
    const db = fakeDb({ tables: { applications: [{ id: "a1", company: "Stripe", position: "SWE", applied_date: "2026-10-01", status: "Interview", resume_name: null, created_at: "x", deleted_at: null }] } });
    const check = (status: string) =>
      TOOLS.update_application.check!({ company: "Stripe", which: null, status, position: null, resume_name: null, confidence: 0.95 }, ctxFor(`Stripe ${status}`, db.db, { statuses: STATUSES }));
    expect(await check("ghosted")).toMatchObject({ status: "ready", resolved: { status: "Ghosted" } });
    const r = await check("withdrawn");
    expect(r).toMatchObject({ status: "invalid" });
    expect(r.status === "invalid" && r.detail).toContain("Submitted, OA Stage, Interview, Declined, Ghosted");
  });

  it("add_experience: the owner's categories in any case; one that isn't theirs is asked for from their list", async () => {
    const add = (category: string | null) =>
      TOOLS.add_experience.check!({ title: "Zelda", category, recommended_by: null, completed: false, confidence: 0.95 }, ctx("add Zelda to games"));
    expect(await add("games")).toMatchObject({ status: "ready", resolved: { category: "Games" } });
    const asked = await add("Music");
    expect(asked).toMatchObject({ status: "missing", missing: [{ name: "category", options: liveNames(CATEGORIES) }] });
    if (asked.status !== "missing") throw new Error("expected missing");
    expect(TOOLS.add_experience.fill!(asked.resolved, { category: "games" })).toMatchObject({ category: "Games" });
    expect(TOOLS.add_experience.fill!(asked.resolved, { category: "Music" })).toBe("Pick a category.");
  });

  it("the model's enums are the owner's live lists", () => {
    const tools = withOwnerLists(MODEL_TOOLS, { experienceCategories: CATEGORIES });
    const enumOf = (name: string) => (tools.find((t) => t.name === name)!.input_schema.properties as Record<string, { enum?: unknown[] }>).category.enum;
    expect(enumOf("add_experience")).toEqual([...liveNames(CATEGORIES), null]);
    expect(enumOf("log_spending")).toContain("Food & drink");
    // The shared definitions keep the starting list.
    expect((MODEL_TOOLS.find((t) => t.name === "add_experience")!.input_schema.properties as Record<string, { enum?: unknown[] }>).category.enum).toContain("Books");
  });
});
