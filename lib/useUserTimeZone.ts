"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { deviceTimezone } from "./deviceTimezone";

/**
 * The user's zone from Settings (settings.timezone), which event times and "today" are read in;
 * the device's when that read fails, so a screen still shows times. Undefined while loading.
 */
export function useUserTimeZone(): string | null | undefined {
  const [zone, setZone] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    createClient().from("settings").select("timezone").eq("id", 1).maybeSingle()
      .then(({ data }) => live && setZone(data?.timezone || deviceTimezone() || null));
    return () => {
      live = false;
    };
  }, []);
  return zone;
}
