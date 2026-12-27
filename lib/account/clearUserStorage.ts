import { privateKeyring } from "@/lib/privateJournals/privateKeyring";

const DEVICE_KEYS = new Set(["talos.theme", "talos.textSize"]);

/**
 * Forgets everything this browser kept for the signed-in user: the day's chat transcript, resume
 * drafts, the last known tabs and switches, and the rest of the talos.* keys. Device-level
 * preferences (theme, text size) stay, since they belong to the browser. Run on sign-out, on
 * deleting the account, and when another account signs in, so the next person on this device
 * never sees the last one's data. The private-journal keys go too (signOutHere waits for that).
 */
export function clearUserStorage(): void {
  try {
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).filter(
      (k): k is string => !!k && k.startsWith("talos.") && !DEVICE_KEYS.has(k),
    );
    keys.forEach((k) => localStorage.removeItem(k));
    document.documentElement.classList.remove("no-plaid");
  } catch {}
  void privateKeyring.forget();
}
