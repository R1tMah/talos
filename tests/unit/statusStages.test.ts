// Settings > Applications > Statuses and stages: each status's stage in plain words, keyed by
// status id, never guessed from its name, and a database without the table degrades.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  select: vi.fn(),
  rpc: vi.fn(),
}));
vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({ from: () => ({ select: db.select }), rpc: db.rpc }),
}));
const undo = vi.hoisted(() => ({ announceWrite: vi.fn(), dataChanged: vi.fn() }));
vi.mock("@/lib/undo", () => ({ ...undo, useDataChanged: () => {} }));

import { OwnerListSheet } from "@/components/OwnerListSheet";
import { StatusStageNote } from "@/components/StatusStageNote";
import { StatusStageSelect } from "@/components/StatusStageSelect";
import { describeRow } from "@/lib/actionText";
import type { StageRow } from "@/lib/opportunity/OpportunityV1";
import type { ListRow } from "@/lib/ownerLists";
import { loadStageChoices } from "@/lib/recruiting/loadStageChoices";
import { readStageChoices } from "@/lib/recruiting/readStageChoices";
import { setStatusStage } from "@/lib/recruiting/setStatusStage";
import { STAGE_OPTIONS } from "@/lib/recruiting/STAGE_OPTIONS";
import { stageOptionOf } from "@/lib/recruiting/stageOptionOf";
import { statusStageOf } from "@/lib/recruiting/statusStageOf";

const row = (id: string, name: string, key: string | null = null, removed = false): ListRow => ({ id, name, key, removed });
const choice = (status_id: string, stage: string | null, closure_reason: string | null = null, deleted_at: string | null = null): StageRow =>
  ({ status_id, stage, closure_reason, deleted_at });

const LIST = [
  row("s1", "Applied", "applied"), row("s2", "OA Stage", "oa"), row("s3", "Onsite", "interview"), row("s4", "Offer", "offer"),
  row("s5", "Rejected", "rejected"), row("s6", "Ghosted"), row("s7", "Phone screen"), row("s8", "Interview 2"),
];
const option = (id: string) => STAGE_OPTIONS.find((o) => o.id === id)!;
const label = (r: ListRow, list: readonly ListRow[], choices: StageRow[]) => {
  const s = statusStageOf(r, list, choices);
  return stageOptionOf(s.stage, s.closureReason)?.label ?? null;
};

beforeEach(() => {
  db.select.mockReset();
  db.rpc.mockReset();
  undo.announceWrite.mockReset();
  undo.dataChanged.mockReset();
});

describe("stage options", () => {
  it("name every stage but saved, and each closure reason once, in plain words", () => {
    expect(STAGE_OPTIONS.map((o) => o.label)).toEqual([
      "Applied", "Assessment", "Interview", "Offer",
      "Closed — rejected", "Closed — withdrawn", "Closed — accepted", "Closed — no response", "Closed — other",
    ]);
    expect(new Set(STAGE_OPTIONS.map((o) => o.id)).size).toBe(STAGE_OPTIONS.length);
    expect(STAGE_OPTIONS.every((o) => o.closureReason === null || o.stage === "closed")).toBe(true);
  });

  it("map back from every stage and closure reason to its own option", () => {
    for (const o of STAGE_OPTIONS) expect(stageOptionOf(o.stage, o.closureReason)).toBe(o);
  });

  it("have none for no stage or for saved", () => {
    expect(stageOptionOf(null, null)).toBeNull();
    expect(stageOptionOf("saved", null)).toBeNull();
  });
});

describe("a status's stage", () => {
  it("is its starting key's when the user chose none", () => {
    expect(LIST.slice(0, 5).map((r) => label(r, LIST, []))).toEqual(["Applied", "Assessment", "Interview", "Offer", "Closed — rejected"]);
  });

  it("is none for a custom status, whatever its words say", () => {
    expect(LIST.slice(5).map((r) => label(r, LIST, []))).toEqual([null, null, null]);
  });

  it("is the user's choice, by status id, so a rename keeps it", () => {
    const choices = [choice("s7", "interview"), choice("s6", "closed", "no_response")];
    expect(label(LIST[6], LIST, choices)).toBe("Interview");
    expect(label(LIST[5], LIST, choices)).toBe("Closed — no response");
    const renamed = LIST.map((r) => (r.id === "s7" ? { ...r, name: "Recruiter call" } : r));
    expect(label(renamed[6], renamed, choices)).toBe("Interview");
  });

  it("follows a choice over the key, and falls back to the key once it's cleared or undone", () => {
    expect(label(LIST[4], LIST, [choice("s5", "closed", "withdrawn")])).toBe("Closed — withdrawn");
    expect(label(LIST[4], LIST, [choice("s5", null)])).toBe("Closed — rejected");
    expect(label(LIST[6], LIST, [choice("s7", "offer", null, "2026-12-20T00:00:00Z")])).toBeNull();
  });

  it("is the live status's when a removed one had the same name", () => {
    const list = [...LIST, row("old", "Ghosted", null, true)];
    expect(label(list[5], list, [choice("old", "closed", "rejected")])).toBeNull();
    expect(label(list[5], list, [choice("s6", "closed", "rejected")])).toBe("Closed — rejected");
  });
});

describe("reading stage choices", () => {
  it("treats a database without the table as no choices, unavailable", async () => {
    for (const code of ["PGRST205", "42P01"]) {
      db.select.mockResolvedValueOnce({ data: null, error: { code } });
      expect(await readStageChoices()).toEqual({ choices: [], available: false });
    }
    db.select.mockResolvedValueOnce({ data: null, error: { code: "PGRST205" } });
    expect(await loadStageChoices()).toEqual([]);
  });

  it("fails on any other error, so the editor offers a retry", async () => {
    db.select.mockResolvedValue({ data: null, error: { code: "57014" } });
    expect(await readStageChoices()).toBeNull();
    expect(await loadStageChoices()).toBeNull();
  });

  it("returns the rows when the table is there", async () => {
    const rows = [choice("s6", "closed", "no_response")];
    db.select.mockResolvedValue({ data: rows, error: null });
    expect(await readStageChoices()).toEqual({ choices: rows, available: true });
    expect(await loadStageChoices()).toEqual(rows);
  });
});

describe("choosing a stage", () => {
  it("sends the closure reason only with closed, and offers Undo", async () => {
    const out = { status: "saved", row: { status_id: "s7" }, action_id: "a1" };
    db.rpc.mockResolvedValue({ data: out, error: null });
    expect(await setStatusStage("s7", option("interview"))).toBe("saved");
    expect(db.rpc).toHaveBeenLastCalledWith("set_application_status_stage", { p_status_id: "s7", p_stage: "interview" });
    await setStatusStage("s6", option("closed:no_response"));
    expect(db.rpc).toHaveBeenLastCalledWith("set_application_status_stage", { p_status_id: "s6", p_stage: "closed", p_closure_reason: "no_response" });
    await setStatusStage("s6", option("closed"));
    expect(db.rpc).toHaveBeenLastCalledWith("set_application_status_stage", { p_status_id: "s6", p_stage: "closed" });
    expect(undo.announceWrite).toHaveBeenCalledWith("application_status_stages", out);
    expect(undo.dataChanged).toHaveBeenCalledTimes(3);
  });

  it("reports a removed status and failures without announcing a write", async () => {
    db.rpc.mockResolvedValueOnce({ data: { status: "not_found" }, error: null });
    expect(await setStatusStage("gone", option("offer"))).toBe("not_found");
    db.rpc.mockResolvedValueOnce({ data: null, error: { code: "PGRST202" } });
    expect(await setStatusStage("s1", option("offer"))).toBe("failed");
    db.rpc.mockResolvedValueOnce({ data: { status: "invalid" }, error: null });
    expect(await setStatusStage("s1", option("offer"))).toBe("failed");
    expect(undo.announceWrite).not.toHaveBeenCalled();
  });

  it("reads as the status's stage in the Undo toast", () => {
    expect(describeRow("application_status_stages", { status_id: "s7", stage: "interview" })).toBe("status's stage");
  });
});

describe("the editor", () => {
  const html = (kind: "status" | "spend", list: ListRow[]) =>
    renderToStaticMarkup(createElement(OwnerListSheet, { kind, list, onClose: () => {} }));

  it("shows a stage picker for statuses only", () => {
    expect(html("status", LIST)).toContain('aria-label="Stage for Ghosted"');
    expect(html("spend", [row("c1", "Food"), row("c2", "Other", "other")])).not.toContain("Stage for");
  });

  it("asks for a stage for an unclassified status, and shows the one a status has", () => {
    const pick = (r: ListRow, choices: StageRow[] = []) =>
      renderToStaticMarkup(createElement(StatusStageSelect, { row: r, list: LIST, choices, disabled: false, onPick: () => {} }));
    expect(pick(LIST[5])).toContain("Choose a stage");
    expect(pick(LIST[5], [choice("s6", "closed", "no_response")])).toMatch(/<option value="closed:no_response" selected="">/);
    expect(pick(LIST[1])).toMatch(/<option value="assessment" selected="">/);
    expect(pick(LIST[1])).not.toContain("Choose a stage");
  });

  it("says why stages can't be changed, offers a retry, and counts unclassified statuses", () => {
    const note = (status: "loading" | "ready" | "unavailable" | "failed", unclassified = 0) =>
      renderToStaticMarkup(createElement(StatusStageNote, { status, unclassified, onRetry: () => {} }));
    expect(note("unavailable")).toContain("needs an update");
    expect(note("failed")).toContain("Retry");
    expect(note("ready", 3)).toContain("3 statuses have no stage yet");
    expect(note("ready", 1)).toContain("1 status has no stage yet");
    expect(note("ready", 0)).toBe("");
    expect(note("loading", 3)).toBe("");
  });
});
