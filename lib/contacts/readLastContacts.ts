import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../database.types";
import { pageAll } from "../pageAll";
import { isMissingDbObject } from "../recruiting/isMissingDbObject";
import { lastContactOn } from "./lastContactOn";

/**
 * Each contact's last contact date from its live interactions (only `contactIds` when given),
 * by contact id; null when a read fails, `missing` when the table isn't there.
 */
export async function readLastContacts(db: SupabaseClient<Database>, contactIds?: readonly string[]): Promise<Map<string, string> | null | "missing"> {
  let missing = false;
  const rows = await pageAll(
    async (after, size) => {
      let q = db.from("contact_interactions").select("id, contact_id, occurred_on").is("deleted_at", null).order("id").limit(size);
      if (contactIds) q = q.in("contact_id", [...contactIds]);
      const res = await (after ? q.gt("id", after) : q);
      if (isMissingDbObject(res.error)) missing = true;
      return res;
    },
    (r) => r.id,
  );
  if (missing) return "missing";
  if (!rows) return null;
  const by = new Map<string, { occurredOn: string }[]>();
  for (const r of rows) by.set(r.contact_id, [...(by.get(r.contact_id) ?? []), { occurredOn: r.occurred_on }]);
  return new Map([...by].map(([id, list]) => [id, lastContactOn(list)!]));
}
