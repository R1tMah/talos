/**
 * /login opens on the welcome screen, which explains TALOS before the install guide or signup
 * asks anything. Only a return from Google (?code / ?error) and connector consent (/api/oauth/…)
 * skip it: both are partway through a sign-in that must finish in this browser.
 */
export function skipsWelcome({ hasOAuthReturn, next }: { hasOAuthReturn: boolean; next: string }): boolean {
  return hasOAuthReturn || next.startsWith("/api/oauth/");
}
