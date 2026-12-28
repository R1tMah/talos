import type { CustomJournal } from "@/lib/journals";
import type { JournalDestination } from "./JournalDestination";
import { normalizeJournalName } from "./normalizeJournalName";

/**
 * Every journal this account can save a Chat entry to, in the Journals chips' order. Work is the
 * owner's alone. Personal is hidden while Journals is archived (Chat would refuse it); Uncategorized
 * and live custom journals stay, as they always have. Two custom journals with the same name (only
 * possible from before names were checked) are told apart by a number, so a pick is never ambiguous.
 */
export function journalDestinations(opts: { owner?: boolean; archived?: ReadonlySet<string>; customJournals?: readonly CustomJournal[] }): JournalDestination[] {
  const out: JournalDestination[] = [{ key: "uncategorized", label: "Uncategorized", receiptLabel: "Uncategorized", kind: "uncategorized" }];
  if (!opts.archived?.has("personal")) out.push({ key: "personal", label: "Personal", receiptLabel: "Personal journal", kind: "personal" });
  if (opts.owner === true) out.push({ key: "journal", label: "Work", receiptLabel: "Work journal", kind: "journal" });
  const seen = new Map<string, number>();
  for (const j of opts.customJournals ?? []) {
    const n = (seen.get(normalizeJournalName(j.name)) ?? 0) + 1;
    seen.set(normalizeJournalName(j.name), n);
    const label = n > 1 ? `${j.name.trim()} (${n})` : j.name;
    out.push({ key: j.id, label, receiptLabel: label, kind: "custom", journalId: j.id });
  }
  return out;
}
