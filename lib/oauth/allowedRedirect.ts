/** Gemini's OAuth redirects, and Claude's, so Claude could switch to OAuth later. */
const HOSTS = new Set(["oauth-redirect.googleusercontent.com", "claude.ai", "claude.com"]);

/** True for an https redirect URI on one of the hosts above: no port, no credentials, no fragment. */
export function allowedRedirect(uri: unknown): uri is string {
  if (typeof uri !== "string" || uri.length > 500) return false;
  let u: URL;
  try {
    u = new URL(uri);
  } catch {
    return false;
  }
  return u.protocol === "https:" && HOSTS.has(u.hostname) && !u.port && !u.username && !u.password && !u.hash && !uri.includes("#");
}
