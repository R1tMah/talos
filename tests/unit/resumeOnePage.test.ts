// @vitest-environment happy-dom
// One Resume page: Documents and the four Resume tools were five Home cards, now one. Saved orders
// and groups still name the old cards, so every read of them gives the Resume card instead, and
// the page's rows each say one line about what they hold.
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import type { LibraryDocument } from "@/lib/documents/LibraryDocument";
import { groupableCard } from "@/lib/groupableCards";
import { mergeCardIds } from "@/lib/mergeCardIds";
import { mergeGroupCards } from "@/lib/mergeGroupCards";
import { readSavedLayout } from "@/lib/readSavedLayout";
import { resumeSummaryLines } from "@/lib/resumeSummaryLines";
import type { TrackerGroup } from "@/lib/trackerGroup";
import { useDashboardOrder } from "@/lib/useDashboardOrder";
import { useTrackerGroupList } from "@/lib/useTrackerGroupList";

const OLD = ["documents", "resume-base", "resume-bank", "resume-templates", "resume-files"];

const saved = vi.hoisted(() => ({
  order: [] as string[],
  groups: [] as { id: string; name: string; icon: string; member_ids: string[]; rows: unknown }[],
}));

vi.mock("@/utils/supabase/client", () => ({
  createClient: () => {
    const answer = (table: string) =>
      table === "dashboard_order" ? { data: { card_ids: saved.order }, error: null }
      : table === "tracker_groups" ? { data: saved.groups, error: null }
      : { data: [], error: null };
    const query = (table: string): unknown => new Proxy({}, {
      get: (_, prop) => (prop === "then" ? (ok: (v: unknown) => void) => ok(answer(table)) : () => query(table)),
    });
    return { from: query };
  },
}));

const group = (id: string, memberIds: string[], rows: TrackerGroup["rows"] = {}): TrackerGroup => ({ id, name: id, icon: "list", memberIds, rows });

describe("old card ids read as the Resume card", () => {
  it("none of the old cards exists any more, and Resume does", () => {
    for (const id of OLD) expect(groupableCard(id), id).toBeUndefined();
    expect(groupableCard("resume")).toMatchObject({ title: "Resume", follows: "applications", href: "/tabs/resume" });
  });

  it("an order: each old card becomes Resume, once, where the first of them was; markers follow", () => {
    expect(mergeCardIds(["weight", "documents", "runs", "resume-bank", "resume-files", "chess"])).toEqual(["weight", "resume", "runs", "chess"]);
    expect(mergeCardIds(["@swap/resume-templates", "group:x", "@swap/documents", "@seeded/v1"])).toEqual(["@swap/resume", "group:x", "@seeded/v1"]);
    expect(mergeCardIds(["resume", "resume-base"])).toEqual(["resume"]);
    const untouched = ["weight", "group:a", "journal:j1", "@swap/letters", "@seeded/v1"];
    expect(mergeCardIds(untouched)).toEqual(untouched);
  });

  it("a group: old members become one Resume, in place, and stats picked for them go", () => {
    const rec = group("rec", ["applications", "contacts", ...OLD], { stats: [{ card: "resume-base", key: "about" }, { card: "applications", key: "total" }] });
    const [out] = mergeGroupCards([rec]);
    expect(out.memberIds).toEqual(["applications", "contacts", "resume"]);
    expect(out.rows).toEqual({ stats: [{ card: "applications", key: "total" }] });
    const legacyRows = mergeGroupCards([group("g", ["documents", "applications"], { documents: ["x"], applications: ["total"] })])[0].rows;
    expect(legacyRows).toEqual({ applications: ["total"] });
  });

  it("old cards split across groups: Resume stays in the oldest, so no card is in two groups", () => {
    const out = mergeGroupCards([group("a", ["weight", "documents"]), group("b", ["resume-bank", "runs"]), group("c", ["resume-files"])]);
    expect(out.map((g) => g.memberIds)).toEqual([["weight", "resume"], ["runs"], []]);
  });

  it("a group with no old card is handed back as it was", () => {
    const g = group("w", ["weight", "lifts"]);
    expect(mergeGroupCards([g])[0]).toBe(g);
  });

  it("Home's saved layout, read away from Home, already has Resume", async () => {
    saved.order = ["weight", "resume-base", "group:rec", "@seeded/v1"];
    saved.groups = [{ id: "rec", name: "Recruiting", icon: "briefcase", member_ids: ["applications", ...OLD], rows: {} }];
    const layout = await readSavedLayout();
    expect(layout?.order).toEqual(["weight", "resume", "group:rec", "@seeded/v1"]);
    expect(layout?.groups[0].memberIds).toEqual(["applications", "resume"]);
  });

  it("Home's own reads of the order and the groups have Resume too", async () => {
    saved.order = ["documents", "runs", "resume-templates"];
    saved.groups = [{ id: "rec", name: "Recruiting", icon: "briefcase", member_ids: ["callbacks", "resume-files", "documents"], rows: {} }];
    const seen: { order: string[] | null; groups: TrackerGroup[] | null } = { order: null, groups: null };
    function Probe() {
      seen.order = useDashboardOrder().order;
      seen.groups = useTrackerGroupList().groups;
      return null;
    }
    const root = createRoot(document.createElement("div"));
    await act(async () => root.render(createElement(Probe)));
    await act(async () => {});
    expect(seen.order).toEqual(["resume", "runs"]);
    expect(seen.groups?.[0].memberIds).toEqual(["callbacks", "resume"]);
    act(() => root.unmount());
  });
});

describe("the Resume page's one-line summaries", () => {
  const NOON = "2026-12-03T12:00:00Z";
  const doc = (o: Partial<LibraryDocument>): LibraryDocument => ({
    id: "d", kind: "resume", name: "R", workingCopy: null, versions: [], archived: false, created: NOON, updated: NOON, ...o,
  });
  const summary = {
    templates: { count: 2, updated: "2026-12-10T12:00:00Z" },
    bank: { entries: 1, bullets: 12, updated: "2026-12-20T12:00:00Z" },
    prompt: { custom: false },
  };

  it("says how much each holds and when it last changed", () => {
    const docs = [doc({ id: "a" }), doc({ id: "b", archived: true, updated: "2026-12-05T12:00:00Z" })];
    expect(resumeSummaryLines(summary, { status: "ready", data: docs })).toEqual({
      documents: "1 document · updated Dec 5, 2026",
      base: "2 base resumes",
      bank: "1 entry · 12 bullets · edited Dec 20, 2026",
      templates: "2 templates · edited Dec 10, 2026",
      files: "Starter prompt wording · base text · resume PDFs",
    });
  });

  it("empty, loading, failed and no-library states each read plainly", () => {
    const empty = { templates: { count: 0, updated: null }, bank: { entries: 0, bullets: 0, updated: null }, prompt: { custom: true } };
    expect(resumeSummaryLines(empty, { status: "ready", data: [] })).toEqual({
      documents: "None yet: upload a resume or cover letter",
      base: "Add a template first",
      bank: "Empty",
      templates: "None yet",
      files: "Your prompt wording · base text · resume PDFs",
    });
    expect(Object.values(resumeSummaryLines(null, null))).toEqual([null, null, null, null, null]);
    const failed = resumeSummaryLines({ templates: null, bank: null, prompt: null }, { status: "failed", reason: "documents" });
    expect(new Set(Object.values(failed))).toEqual(new Set(["Couldn’t load"]));
    expect(resumeSummaryLines(summary, { status: "unavailable" }).documents).toBe("Not available yet");
  });

  it("a new version counts as a change to its document", () => {
    const v = { id: "v", documentId: "d", format: "file", source: "upload", label: null, path: "p", fileName: "f.pdf", fileType: "application/pdf", bytes: 1, url: null, duplicatedFromId: null, copiedFrom: null, archived: false, created: "2026-12-22T12:00:00Z" } as const;
    expect(resumeSummaryLines(summary, { status: "ready", data: [doc({ versions: [v] })] }).documents).toBe("1 document · updated Dec 22, 2026");
  });
});
