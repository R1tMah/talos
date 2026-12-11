"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";

/** Whether the signed-in user is the owner (public.is_owner()); null until known, false if the read fails. */
export function useIsOwner(): boolean | null {
  const [owner, setOwner] = useState<boolean | null>(null);
  useEffect(() => {
    createClient().rpc("is_owner").then(({ data, error }) => setOwner(!error && data === true), () => setOwner(false));
  }, []);
  return owner;
}
