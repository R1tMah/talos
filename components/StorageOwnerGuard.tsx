"use client";

import { useEffect } from "react";
import { storageOwnerChanged } from "@/lib/account/storageOwnerChanged";
import { createClient } from "@/utils/supabase/client";

/**
 * When a different account signs in on this browser, clears what the last one left in
 * localStorage and reloads once, so stores already read from it start over. Covers every way
 * in (password, email code, Google) without each sign-in screen having to remember.
 */
export function StorageOwnerGuard() {
  useEffect(() => {
    createClient()
      .auth.getClaims()
      .then(({ data }) => {
        const userId = data?.claims?.sub;
        if (userId && storageOwnerChanged(userId)) location.reload();
      })
      .catch(() => {});
  }, []);
  return null;
}
