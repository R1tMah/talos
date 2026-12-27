"use client";

import { createClient } from "@/utils/supabase/client";
import { privateKeyring } from "@/lib/privateJournals/privateKeyring";
import { clearUserStorage } from "./clearUserStorage";

/**
 * Signs out on this device only, then goes to /login. Local scope, so the user's other devices
 * stay signed in. A failed sign-out still leaves: the login screen is where they wanted to be.
 * What the browser kept for them goes too (clearUserStorage), and the private-journal keys, so
 * this device has to unlock again after signing back in.
 */
export async function signOutHere(): Promise<void> {
  await createClient().auth.signOut({ scope: "local" }).catch(() => {});
  clearUserStorage();
  await privateKeyring.forget();
  window.location.replace("/login");
}
