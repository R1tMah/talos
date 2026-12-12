"use client";

import { createClient } from "@/utils/supabase/client";
import { clearUserStorage } from "./clearUserStorage";

/**
 * Signs out on this device only, then goes to /login. Local scope, so the user's other devices
 * stay signed in. A failed sign-out still leaves: the login screen is where they wanted to be.
 * What the browser kept for them goes too (clearUserStorage).
 */
export async function signOutHere(): Promise<void> {
  await createClient().auth.signOut({ scope: "local" }).catch(() => {});
  clearUserStorage();
  window.location.replace("/login");
}
