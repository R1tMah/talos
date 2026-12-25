import { describe, expect, it } from "vitest";
import type { OpportunityContact } from "@/lib/contacts/Contact";
import type { OpportunityDocument } from "@/lib/documents/LibraryDocument";
import { attachmentsSummary } from "@/lib/jobFolds/attachmentsSummary";
import { contactsFold } from "@/lib/jobFolds/contactsFold";
import { documentsSummary } from "@/lib/jobFolds/documentsSummary";
import { eventsFold } from "@/lib/jobFolds/eventsFold";
import { firstLine } from "@/lib/jobFolds/firstLine";
import { nextActionFold } from "@/lib/jobFolds/nextActionFold";
import { prepSummary } from "@/lib/jobFolds/prepSummary";
import { statusHistorySummary } from "@/lib/jobFolds/statusHistorySummary";

const TODAY = "2026-12-24";

describe("next action", () => {
  it("names the action and when it's due; opens only on or after its day", () => {
    expect(nextActionFold(null, TODAY)).toEqual({ summary: "None set", open: false });
    expect(nextActionFold({ body: "Follow up", due: "2026-12-30" }, TODAY)).toEqual({ summary: "Follow up · Due Dec 30", open: false });
    expect(nextActionFold({ body: "Follow up", due: TODAY }, TODAY)).toEqual({ summary: "Follow up · Due today", open: true });
    expect(nextActionFold({ body: "Follow up", due: "2026-12-20" }, TODAY)).toEqual({ summary: "Follow up · Overdue, Dec 20", open: true });
    expect(nextActionFold({ body: "Follow up", due: null }, TODAY)).toEqual({ summary: "Follow up · No date", open: false });
  });
});

describe("events", () => {
  const now = new Date("2026-12-24T12:00:00Z");
  const ev = (kind: string, date: string | null, status: "scheduled" | "completed" | "canceled") => ({ kind, date, status, startsAt: null, durationMinutes: null });

  it("the next scheduled one, opening within a week; canceled ones are skipped", () => {
    expect(eventsFold([], now, TODAY)).toEqual({ summary: "None yet", open: false });
    expect(eventsFold([ev("Screen", "2026-12-10", "completed"), ev("Interview", "2026-12-31", "scheduled")], now, TODAY))
      .toEqual({ summary: "Interview · Thu, Dec 31", open: true });
    expect(eventsFold([ev("Interview", "2027-01-01", "scheduled")], now, TODAY).open).toBe(false);
    expect(eventsFold([ev("Interview", "2026-12-26", "canceled"), ev("Final", "2027-01-05", "scheduled")], now, TODAY))
      .toEqual({ summary: "Final · Tue, Jan 5", open: false });
  });

  it("with nothing ahead, the latest and how it went", () => {
    expect(eventsFold([ev("Screen", "2026-12-10", "completed"), ev("Interview", null, "canceled")], now, TODAY))
      .toEqual({ summary: "Interview · No date · Canceled", open: false });
    expect(eventsFold([ev("Screen", "2026-12-10", "completed")], now, TODAY).summary).toBe("Screen · Thu, Dec 10 · Held");
  });
});

it("status history: when applied, or saved before that, and how many changes since", () => {
  expect(statusHistorySummary([{ kind: "saved", date: "2026-11-28" }])).toBe("Saved Nov 28");
  expect(statusHistorySummary([
    { kind: "saved", date: "2026-11-28" },
    { kind: "applied", date: "2026-12-02", status: null },
    { kind: "status", at: "2026-12-08T15:00:00Z", from: "Applied", to: "Interview" },
  ])).toBe("Applied Dec 2 · 1 change");
  expect(statusHistorySummary([{ kind: "status", at: "2026-12-08T15:00:00Z", from: "A", to: "B" }, { kind: "status", at: "2026-12-09T15:00:00Z", from: "B", to: "C" }])).toBe("2 changes");
});

it("contacts: the first name and how many more; a due follow-up opens it", () => {
  const row = (name: string, due: string | null = null) =>
    ({ contact: { name }, followUp: due ? { due } : null }) as unknown as Pick<OpportunityContact, "contact" | "followUp">;
  expect(contactsFold([], TODAY)).toEqual({ summary: "None linked", open: false });
  expect(contactsFold([row("Jane Doe")], TODAY)).toEqual({ summary: "Jane Doe", open: false });
  expect(contactsFold([row("Jane Doe"), row("Sam Lee", "2027-01-02")], TODAY)).toEqual({ summary: "Jane Doe +1", open: false });
  expect(contactsFold([row("Jane Doe"), row("Sam Lee", TODAY)], TODAY)).toEqual({ summary: "Jane Doe +1 · Follow-up due", open: true });
});

it("documents: from the link's snapshot, with its intended or submitted marker", () => {
  const link = (documentName: string, use: "intended" | "submitted", submittedAt: string | null = null) =>
    ({ documentName, use, submittedAt, documentKind: "resume", versionLabel: null, format: "file", fileName: "a.pdf", fileType: "application/pdf", url: null, linked: "2026-12-01T12:00:00Z" }) as OpportunityDocument;
  expect(documentsSummary([])).toBe("None chosen");
  expect(documentsSummary([link("Resume (Fall 2026)", "submitted", "2026-12-02T12:00:00Z")])).toBe("Resume (Fall 2026) · Submitted Dec 2");
  expect(documentsSummary([link("Resume", "intended")])).toBe("Resume · Intended");
  expect(documentsSummary([link("Resume", "submitted"), link("Cover letter", "intended")])).toBe("Resume +1 · 1 submitted");
  expect(documentsSummary([link("Resume", "intended"), link("Cover letter", "intended")])).toBe("Resume +1 · Intended");
});

it("attachments, preparation and the job description in a few words", () => {
  expect(attachmentsSummary([])).toBe("None");
  expect(attachmentsSummary([{ kind: "file" }, { kind: "link" }, { kind: "file" }])).toBe("2 files, 1 link");
  expect(attachmentsSummary([{ kind: "note" }])).toBe("1 note");
  expect(prepSummary([])).toBe("Nothing logged");
  expect(prepSummary([{ date: "2026-12-10" }, { date: "2026-12-01" }, { date: "2026-11-20" }])).toBe("3 sessions · last Dec 10");
  expect(firstLine("\n  Senior Nurse, nights  \nLead the shift.")).toBe("Senior Nurse, nights");
  expect(firstLine("  \n ")).toBe("");
});
