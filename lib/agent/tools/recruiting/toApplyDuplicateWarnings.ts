import { readCaptureDuplicates } from "@/lib/capture/readCaptureDuplicates";
import type { Db } from "../Db";
import { nameList } from "./nameList";

/** The same for a to-apply entry: one already on the list is the question. */
export async function toApplyDuplicateWarnings(db: Db, employer: string, role: string): Promise<string[]> {
  const found = await readCaptureDuplicates(db, { employer, role, url: "" });
  if (!found) return ["Couldn't check your to-apply list for a duplicate. Save anyway?"];
  const open = found.filter((m) => m.kind === "reminder");
  return open.length ? [`Already on your to-apply list: ${nameList(open)}.`] : [];
}
