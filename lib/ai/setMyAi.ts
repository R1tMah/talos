import { createClient } from "@/utils/supabase/client";
import { aiOffStore } from "./aiOffStore";

/** Turns this user's own AI on or off (set_my_ai). True when it's now as asked. */
export async function setMyAi(on: boolean): Promise<boolean> {
  const { data, error } = await createClient().rpc("set_my_ai", { p_on: on });
  const status = (data as { status?: string } | null)?.status;
  if (error || (status !== "saved" && status !== "unchanged")) return false;
  aiOffStore.set(!on);
  return true;
}
