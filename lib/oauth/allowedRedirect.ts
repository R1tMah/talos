/** Gemini's OAuth redirects, and Claude's, so Claude could switch to OAuth later. */
const HOSTS = new Set(["oauth-redirect.googleusercontent.com", "claude.ai", "claude.com"]);
// Google's redirect host has variants (sandbox, test) that Gemini registers alongside it. Only
// oauth-redirect* names: the rest of googleusercontent.com serves pages anyone can publish.
const GOOGLE_VARIANT = /^oauth-redirect(-[a-z0-9]+)*\.googleusercontent\.com$/;

/** True for an https redirect URI on one of the hosts above: no port, no credentials, no fragment. */
export function allowedRedirect(uri: unknown): uri is string {
  if (typeof uri !== "string" || uri.length > 500) return false;
  let u: URL;
  try {
    u = new URL(uri);
  } catch {
    return false;
  }
  return u.protocol === "https:" && (HOSTS.has(u.hostname) || GOOGLE_VARIANT.test(u.hostname)) && !u.port && !u.username && !u.password && !u.hash && !uri.includes("#");
}
