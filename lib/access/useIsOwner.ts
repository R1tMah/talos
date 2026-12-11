"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";

/** Whether the signed-in user is the owner (is_owner()); false until known, and when the check fails. */
export function useIsOwner(): boolean {
  const [owner, setOwner] = useState(false);
  useEffect(() => {
    createClient().rpc("is_owner").then(({ data }) => setOwner(data === true));
  }, []);
  return owner;
}
