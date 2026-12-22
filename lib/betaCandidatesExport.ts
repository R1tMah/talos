import { CANDIDATE_STATUS_LABELS, type BetaCandidate, type BetaEntry } from "./betaCandidatesData";
import { betaDayOf } from "./betaDayOf";
import { fmtDay } from "./date";
import type { TabExport } from "./exportTab";

const KIND_LABELS: Record<BetaEntry["kind"], string> = { feedback: "Feedback", update: "Update", status: "Status" };

/**
 * Beta candidates export (newest first). Markdown gives each person a heading, why they'd be
 * good, and their entries as a dated bullet list, newest first; CSV has one row per person with
 * the same entries one per line. An approximate date (split from an old undated note) has a ~.
 */
export function betaCandidatesExport(rows: BetaCandidate[], entries: BetaEntry[]): TabExport {
  const byCandidate = new Map<string, BetaEntry[]>();
  for (const e of entries) byCandidate.set(e.candidateId, [...(byCandidate.get(e.candidateId) ?? []), e]);
  const theirs = (id: string) =>
    (byCandidate.get(id) ?? []).toSorted((a, b) => b.notedOn.localeCompare(a.notedOn) || b.createdAt.localeCompare(a.createdAt));

  return {
    title: "Beta candidates",
    columns: [
      { key: "date", label: "Added" },
      { key: "name", label: "Name" },
      { key: "status", label: "Status" },
      { key: "contact", label: "Contact" },
      { key: "account", label: "Account email" },
      { key: "notes", label: "Why beta" },
      { key: "entries", label: "Entries" },
    ],
    rows: rows.map((c) => ({
      id: c.id,
      date: betaDayOf(c.createdAt),
      name: c.name,
      status: CANDIDATE_STATUS_LABELS[c.status],
      contact: c.contact ?? "",
      account: c.accountEmail ?? "",
      notes: c.notes,
      entries: theirs(c.id).map((e) => `${e.dateApprox ? "~" : ""}${e.notedOn} · ${KIND_LABELS[e.kind]} · ${e.body}`).join("\n"),
    })),
    entry: (r) => {
      const head = [r.date ? fmtDay(r.date) : "", r.name, r.status, r.contact].filter(Boolean).join(" · ");
      const bullets = theirs(r.id).map(
        (e) => `- ${e.dateApprox ? "~" : ""}${fmtDay(e.notedOn)} · ${KIND_LABELS[e.kind]}: ${e.body.replace(/\n/g, "\n  ")}`,
      );
      const sections = [r.account ? `Account: ${r.account}` : "", r.notes, bullets.join("\n")].filter(Boolean);
      return `### ${head}${sections.length ? `\n${sections.join("\n\n")}` : ""}`;
    },
  };
}
