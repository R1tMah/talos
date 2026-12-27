/**
 * The invite code in a personal invite link (`?invite=AB12CD34EF`), or null for a bare
 * `?invite` or none. Spaces and dashes a messaging app or a person added are dropped;
 * `check_invite` compares uppercased.
 */
export function inviteCodeFromSearch(search: string): string | null {
  const raw = new URLSearchParams(search).get("invite");
  const code = raw?.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 64);
  return code || null;
}
