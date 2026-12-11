"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";

/** Whether the signed-in user is the owner (public.is_owner()), for owner-only rows; false until known. */
export function useIsOwner() {
  const [owner, setOwner] = useState(false);
  useEffect(() => {
    createClient().rpc("is_owner").then(({ data }) => setOwner(data === true));
  }, []);
  return owner;
}
