import type { Invite } from "@/lib/invites/addInvite";
import { createClient } from "@/utils/supabase/client";
import type { Notice } from "./Notice";

/** Removes an invite (a soft delete) after asking. A used invite's account stays. Null when the owner cancels. */
export async function removeInvite(i: Pick<Invite, "id" | "email" | "used_at">): Promise<Notice | null> {
  if (!window.confirm(`Remove the invite for ${i.email}?${i.used_at ? " They've signed up already: their account stays." : ""}`)) return null;
  const { data, error } = await createClient().rpc("remove_invite", { p_id: i.id });
  const out = data as { status?: string; detail?: string } | null;
  return !error && out?.status === "saved" ? { text: `Removed the invite for ${i.email}.`, ok: true } : { text: out?.detail ?? "Couldn't remove the invite.", ok: false };
}
