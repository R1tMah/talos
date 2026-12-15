import { CANDIDATE_STATUS_LABELS, type BetaCandidate } from "./betaCandidatesData";
import { fmtDay } from "./date";
import type { TabExport } from "./exportTab";

/** Beta candidates export (newest first): Markdown puts notes, updates, and feedback under each entry; CSV has all columns. */
export function betaCandidatesExport(rows: BetaCandidate[]): TabExport {
  return {
    title: "Beta candidates",
    columns: [
      { key: "date", label: "Added" },
      { key: "name", label: "Name" },
      { key: "status", label: "Status" },
      { key: "contact", label: "Contact" },
      { key: "notes", label: "Why beta" },
      { key: "updates", label: "Updates" },
      { key: "feedback", label: "Feedback" },
    ],
    rows: rows.map((c) => ({
      date: c.createdAt.slice(0, 10),
      name: c.name,
      status: CANDIDATE_STATUS_LABELS[c.status],
      contact: c.contact ?? "",
      notes: c.notes,
      updates: c.updates,
      feedback: c.feedback,
    })),
    entry: (r) => {
      const head = [r.date ? fmtDay(r.date) : "", r.name, r.status, r.contact].filter(Boolean).join(" · ");
      const sections = [
        r.notes || "",
        r.updates ? `**Updates:**\n${r.updates}` : "",
        r.feedback ? `**Feedback:**\n${r.feedback}` : "",
      ].filter(Boolean);
      return `### ${head}${sections.length ? `\n${sections.join("\n\n")}` : ""}`;
    },
  };
}
