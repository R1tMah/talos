/**
 * Safari's major version from its Version/NN token, or null without one. From iOS 26 the OS
 * token in the user agent stays at 18_x, so Version is the number that tracks the release.
 */
export function safariVersion(userAgent: string): number | null {
  const m = /Version\/(\d+)/.exec(userAgent);
  return m ? Number(m[1]) : null;
}
