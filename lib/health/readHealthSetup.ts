"use client";

import { createClient } from "@/utils/supabase/client";
import type { HealthSetup } from "./HealthSetup";
import { NO_HEALTH_SETUP } from "./NO_HEALTH_SETUP";

/**
 * The signed-in user's health setup (20261219100000_health_setup). Any failed read, the table not
 * being there yet included (staging gets this code and that migration at nearly the same time),
 * is nothing saved: onboarding then treats health setup as not started, and Settings opens it empty.
 */
export async function readHealthSetup(): Promise<HealthSetup> {
  try {
    const { data, error } = await createClient().from("health_setup").select("status, screen, focus, direction, pace").maybeSingle();
    if (error || !data) return NO_HEALTH_SETUP;
    return {
      status: data.status as HealthSetup["status"],
      screen: data.screen as HealthSetup["screen"],
      focus: data.focus as HealthSetup["focus"],
      direction: data.direction as HealthSetup["direction"],
      // numeric comes back as a string.
      pace: data.pace === null ? null : Number(data.pace),
    };
  } catch {
    return NO_HEALTH_SETUP;
  }
}
