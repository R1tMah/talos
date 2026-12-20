import { dataChanged } from "@/lib/undo";
import { createClient } from "@/utils/supabase/client";

/** Turns this user's Watch on or off. Only settings change: what they added stays as it is. */
export async function setWatchOn(on: boolean): Promise<boolean> {
  const { data, error } = await createClient().rpc("set_watch_on", { p_on: on });
  const status = (data as { status?: string } | null)?.status;
  if (error || (status !== "saved" && status !== "unchanged")) return false;
  dataChanged();
  return true;
}
