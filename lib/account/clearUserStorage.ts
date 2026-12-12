/**
 * Forgets everything this browser kept for the signed-in user: the day's chat transcript, resume
 * drafts, the last known tabs and switches, and the rest of the talos.* keys. Only the theme stays,
 * since it belongs to the device. Run on sign-out, on deleting the account, and when another
 * account signs in, so the next person on this device never sees the last one's data.
 */
export function clearUserStorage(): void {
  try {
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).filter(
      (k): k is string => !!k && k.startsWith("talos.") && k !== "talos.theme",
    );
    keys.forEach((k) => localStorage.removeItem(k));
    document.documentElement.classList.remove("no-plaid");
  } catch {}
}
