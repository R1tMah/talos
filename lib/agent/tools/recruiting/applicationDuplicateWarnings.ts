import { readCaptureDuplicates } from "@/lib/capture/readCaptureDuplicates";
import type { Db } from "../Db";
import { nameList } from "./nameList";

/**
 * Contract §3 for a new application: the same employer and role already in Applications is a
 * warning the owner taps through, never a merge. A to-apply match isn't one: it's the entry the
 * save checks off. A failed read asks too, so it never saves as if there were no duplicate.
 */
export async function applicationDuplicateWarnings(db: Db, employer: string, role: string): Promise<string[]> {
  const found = await readCaptureDuplicates(db, { employer, role, url: "" });
  if (!found) return ["Couldn't check Applications for a duplicate. Save anyway?"];
  const apps = found.filter((m) => m.kind === "application");
  return apps.length ? [`You may already have this one in Applications: ${nameList(apps)}. Save another?`] : [];
}
