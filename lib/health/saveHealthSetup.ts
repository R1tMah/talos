"use client";

import type { Json } from "@/lib/database.types";
import { createClient } from "@/utils/supabase/client";
import type { HealthSetup } from "./HealthSetup";

/** Changes the signed-in user's health setup, only the fields given. Throws when it didn't save. */
export async function saveHealthSetup(changes: Partial<HealthSetup>): Promise<void> {
  const { data, error } = await createClient().rpc("save_health_setup", { p_changes: changes as Json });
  const out = data as { status?: string; detail?: string } | null;
  if (error || out?.status !== "saved") throw new Error(`Couldn't save health setup: ${(error as { message?: string } | null)?.message ?? out?.detail ?? "failed"}`);
}
