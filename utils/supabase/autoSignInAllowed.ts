const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Whether a signed-out request may be signed in as the owner without the login page. Only
 * `npm run live` sets TALOS_AUTO_SIGN_IN, for its prestaging server on 3100 that only the owner
 * uses. That server reads the production database, so the gate also refuses production builds
 * and any request not addressed to this machine (the server binds to 127.0.0.1 as well).
 */
export function autoSignInAllowed(hostname: string, env: Record<string, string | undefined> = process.env): boolean {
  return env.TALOS_AUTO_SIGN_IN === "1" && env.NODE_ENV !== "production" && LOOPBACK.has(hostname);
}
