import type { JournalEntry } from "@/lib/JournalEntry";
import { privateOpener } from "./privateOpener";

/** Journal entries with their text and title opened for this device; ones it can't open come back `locked`. */
export async function openJournalEntries<T extends JournalEntry>(rows: T[]): Promise<T[]> {
  const open = await privateOpener();
  return Promise.all(rows.map(async (r) => {
    const [body, title] = await Promise.all([open(r.body), open(r.title)]);
    return body.locked || title.locked ? { ...r, body: "", title: null, locked: true } : { ...r, body: body.text ?? "", title: title.text };
  }));
}
