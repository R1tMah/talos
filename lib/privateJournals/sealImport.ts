import type { JournalImportEntry } from "@/lib/JournalImportEntry";
import { loadJournalEntries } from "@/lib/loadJournalEntries";
import { encryptText } from "./encryptText";
import { privateKeyring } from "./privateKeyring";
import { PrivateLockedError } from "./PrivateLockedError";
import { PRIVATE_KINDS } from "./PRIVATE_KINDS";

const key = (date: string, title: string | null, body: string) => JSON.stringify([date, title?.trim() || null, body]);

/**
 * An import's entries as the device must send them. With private journals on they're encrypted,
 * so the database can no longer spot repeats: the ones already in the journal, or twice in the
 * archive, are dropped here instead (`skipped`), matching what import_journal_entries skips.
 * Throws PrivateLockedError on a locked device.
 */
export async function sealImport(target: { kind: string; journalId: string | null }, entries: JournalImportEntry[]): Promise<{ entries: JournalImportEntry[]; skipped: number }> {
  const s = await privateKeyring.get();
  if (!s.record || !PRIVATE_KINDS.includes(target.kind)) return { entries, skipped: 0 };
  if (!s.keys) throw new PrivateLockedError();
  const existing = await loadJournalEntries(target.kind, target.journalId ?? undefined, false, false, new AbortController().signal);
  if (existing.some((e) => e.locked)) throw new PrivateLockedError();
  const seen = new Set(existing.map((e) => key(e.logical_date, e.title, e.body)));
  const fresh = entries.filter((e) => {
    const k = key(e.date, e.title, e.body);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const dataKey = s.keys.dataKey;
  return {
    entries: await Promise.all(fresh.map(async (e) => ({
      ...e,
      title: e.title?.trim() ? await encryptText(dataKey, e.title.trim()) : null,
      body: e.body ? await encryptText(dataKey, e.body) : e.body,
    }))),
    skipped: entries.length - fresh.length,
  };
}
