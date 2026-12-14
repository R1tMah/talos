import { CANDIDATE_STATUS_LABELS, type BetaCandidate } from "./betaCandidatesData";
import type { TabExport } from "./exportTab";

/** Beta candidates export (newest first): Markdown puts why-beta notes under each entry; CSV has all columns. */
export function betaCandidatesExport(rows: BetaCandidate[]): TabExport {
  return {
    title: "Beta candidates",
    columns: [
      { key: "date", label: "Added" },
      { key: "name", label: "Name" },
      { key: "status", label: "Status" },
      { key: "contact", label: "Contact" },
      { key: "notes", label: "Why beta" },
    ],
    rows: rows.map((c) => ({
      date: c.createdAt.slice(0, 10),
      name: c.name,
      status: CANDIDATE_STATUS_LABELS[c.status],
      contact: c.contact ?? "",
      notes: c.notes,
    })),
    body: "notes",
  };
}
