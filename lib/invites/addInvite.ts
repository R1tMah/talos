import type { Database } from "@/lib/database.types";
import { createClient } from "@/utils/supabase/client";

export type Invite = Database["public"]["Tables"]["invites"]["Row"];

export type AddInviteResult =
  | { status: "saved" | "unchanged"; invite: Invite }
  | { status: "error"; detail: string };

/**
 * Invites an email (owner only). An email already on the list isn't an error: that invite comes
 * back as `unchanged`, so its link can be shared again.
 */
export async function addInvite(email: string, aiEnabled: boolean, db = createClient()): Promise<AddInviteResult> {
  const { data, error } = await db.rpc("add_invite", { p_email: email, p_ai_enabled: aiEnabled });
  const out = data as { status?: string; detail?: string; row?: Invite } | null;
  if (error || !out) return { status: "error", detail: "Couldn't invite them. Try again." };
  if (out.status === "saved" && out.row) return { status: "saved", invite: out.row };
  if (out.status !== "unchanged") return { status: "error", detail: out.detail ?? "Couldn't invite them." };
  const existing = await db.from("invites").select("*").eq("email", email.trim().toLowerCase()).is("deleted_at", null).maybeSingle();
  if (existing.error || !existing.data) return { status: "error", detail: "Already invited, but couldn't load that invite." };
  return { status: "unchanged", invite: existing.data };
}
