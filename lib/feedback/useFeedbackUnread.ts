"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";

/**
 * For the owner: how many feedback messages are unread ("Failed" if that can't be read).
 * Null for everyone else, and while loading, so the owner-only row stays hidden.
 */
export function useFeedbackUnread(): number | "Failed" | null {
  const [unread, setUnread] = useState<number | "Failed" | null>(null);
  useEffect(() => {
    const db = createClient();
    db.rpc("is_owner").then(async ({ data: owner }) => {
      if (!owner) return;
      const { count, error } = await db.from("feedback").select("id", { count: "exact", head: true }).is("read_at", null).is("deleted_at", null);
      setUnread(error ? "Failed" : count ?? 0);
    });
  }, []);
  return unread;
}
