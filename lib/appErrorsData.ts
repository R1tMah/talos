"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { groupErrors, type ErrorGroup } from "./errors/groupErrors";

/**
 * Settings > Errors: everything in app_errors (the last 30 days; log_app_error prunes the
 * rest), grouped. RLS lets only the owner read it, so for anyone else this is an empty list.
 * The hourly caps keep the table to a few thousand rows at worst, so one read gets it all.
 */
export function useAppErrors() {
  const [groups, setGroups] = useState<ErrorGroup[] | null>(null);
  const [failed, setFailed] = useState(false);

  const reload = useCallback(async () => {
    const { data, error } = await createClient()
      .from("app_errors")
      .select("id, at, user_id, source, route, message, stack, digest, user_agent, fingerprint")
      .order("at", { ascending: false })
      .limit(5000);
    if (error) {
      setFailed(true);
      return;
    }
    setFailed(false);
    setGroups(groupErrors(data));
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  return { groups, failed, reload };
}
