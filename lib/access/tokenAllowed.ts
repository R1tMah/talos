import type { AccountAccess } from "./accountAccess";

/**
 * Whether a token issued at `issuedAtMs` still works for this account: not disabled, and issued
 * after the owner last revoked the user's tokens. A token from before tokens carried an issue
 * time has none, and counts as issued at 0, so any revoke kills it.
 */
export function tokenAllowed(access: AccountAccess, issuedAtMs: number | undefined): boolean {
  if (access.disabledAt) return false;
  if (!access.tokensRevokedAt) return true;
  return (issuedAtMs ?? 0) > Date.parse(access.tokensRevokedAt);
}
