import { describe, expect, it } from "vitest";
import { statusHistory, type StatusAction } from "@/lib/recruiting/statusHistory";

const act = (at: string, from: string | null, to: string, extra: Partial<StatusAction> = {}): StatusAction => ({
  created_at: `2026-12-${at}T10:00:00+00:00`, tool: "manual", undone_at: null, before_status: from, after_status: to, ...extra,
});

describe("statusHistory", () => {
  it("starts with saved and applied, then each change oldest first", () => {
    const h = statusHistory({
      savedOn: "2026-12-01",
      appliedOn: "2026-12-02",
      // Out of order on purpose: the list sorts by time.
      actions: [act("09", "Interview", "Interview 2"), act("02", null, "Applied"), act("05", "Applied", "Interview")],
      renames: [],
    });
    expect(h).toEqual([
      { kind: "saved", date: "2026-12-01" },
      { kind: "applied", date: "2026-12-02", status: "Applied" },
      { kind: "status", at: "2026-12-05T10:00:00+00:00", from: "Applied", to: "Interview" },
      { kind: "status", at: "2026-12-09T10:00:00+00:00", from: "Interview", to: "Interview 2" },
    ]);
  });

  it("skips edits that leave the status alone", () => {
    const h = statusHistory({ savedOn: null, appliedOn: "2026-12-02", actions: [act("03", "Applied", "Applied")], renames: [] });
    expect(h.filter((e) => e.kind === "status")).toEqual([]);
  });

  it("leaves out an undone change and the undo's own row", () => {
    const h = statusHistory({
      savedOn: null,
      appliedOn: "2026-12-02",
      actions: [
        act("04", "Applied", "Rejected", { undone_at: "2026-12-04T10:01:00+00:00" }),
        act("04", "Rejected", "Applied", { tool: "undo" }),
      ],
      renames: [],
    });
    expect(h.filter((e) => e.kind === "status")).toEqual([]);
  });

  it("keeps a redone change once, not the redo's own row", () => {
    // Redo clears the original's undone_at and logs a 'redo' row with the same change.
    const h = statusHistory({
      savedOn: null,
      appliedOn: "2026-12-02",
      actions: [
        act("04", "Applied", "Offer"),
        act("05", "Offer", "Applied", { tool: "undo", undone_at: "2026-12-06T10:00:00+00:00" }),
        act("06", "Applied", "Offer", { tool: "redo" }),
      ],
      renames: [],
    });
    expect(h.filter((e) => e.kind === "status")).toEqual([
      { kind: "status", at: "2026-12-04T10:00:00+00:00", from: "Applied", to: "Offer" },
    ]);
  });

  it("leaves out a status rename, but not a real change at another time", () => {
    const rename = { created_at: "2026-12-07T10:00:00+00:00", before_name: "Interview", after_name: "Interviewing" };
    const h = statusHistory({
      savedOn: null,
      appliedOn: "2026-12-02",
      actions: [act("07", "Interview", "Interviewing"), act("08", "Interviewing", "Offer")],
      renames: [rename],
    });
    expect(h.filter((e) => e.kind === "status")).toEqual([
      { kind: "status", at: "2026-12-08T10:00:00+00:00", from: "Interviewing", to: "Offer" },
    ]);
  });

  it("a saved opportunity has only its saved day", () => {
    expect(statusHistory({ savedOn: "2026-12-01", appliedOn: null, actions: [], renames: [] })).toEqual([{ kind: "saved", date: "2026-12-01" }]);
  });

  it("an application with no insert row (imported before logging) still shows its applied day", () => {
    expect(statusHistory({ savedOn: null, appliedOn: "2026-11-01", actions: [], renames: [] })).toEqual([
      { kind: "applied", date: "2026-11-01", status: null },
    ]);
  });
});
