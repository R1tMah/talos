/**
 * A ?next= path to go to after signing in: same-site paths only, so it can't point elsewhere.
 * Browsers read a backslash as a slash, so "/\evil.com" is "//evil.com", another site.
 */
export const safeNext = (next: string | null, fallback = "/") =>
  next?.startsWith("/") && !/^\/[/\\]/.test(next) ? next : fallback;
