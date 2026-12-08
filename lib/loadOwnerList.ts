import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { LIST_TABLE, type ListKind, type ListRow } from "./ownerLists";

/** One of the owner's lists, removed rows too (rows under them still show), in the owner's order. Null when it can't be read. */
export async function loadOwnerList(db: SupabaseClient<Database>, kind: ListKind): Promise<ListRow[] | null> {
  // The three tables share a shape; one name stands in for the generated types.
  const table = LIST_TABLE[kind] as "spend_categories";
  const { data, error } = await db.from(table).select("id, name, key, deleted_at").order("position").order("id");
  if (error || !data) return null;
  return data.map((c) => ({ id: c.id, name: c.name, key: c.key, removed: c.deleted_at != null }));
}
