import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { sealForUser } from "./sealForUser";

type Args = Record<string, unknown>;

/**
 * A Chat proposal's arguments as they may be stored: a journal entry waiting on a tap
 * ("Where does this go?", Save EOD) is sealed like the saved entry will be, so pending_proposals
 * never holds its words for an account with private journals on. Committing passes the sealed
 * text through (sealForUser), and the card's label then says PRIVATE_ENTRY.
 */
export async function sealProposal<T extends Args>(db: SupabaseClient<Database>, tool: string, args: T): Promise<T> {
  if (tool === "add_note" && typeof args.body === "string") return { ...args, body: await sealForUser(db, args.kind, args.body) };
  if (tool === "save_eod" && Array.isArray(args.notes)) {
    const notes = await Promise.all((args.notes as Args[]).map(async (n) =>
      typeof n?.body === "string" ? { ...n, body: await sealForUser(db, n.kind, n.body) } : n));
    return { ...args, notes };
  }
  return args;
}
