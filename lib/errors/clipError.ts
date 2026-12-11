/** The column limits in app_errors (20261212130000_app_errors.sql), so an insert never fails on length. */
const LIMITS = { message: 1000, stack: 4000, route: 300, digest: 100, userAgent: 300 } as const;

export interface ErrorFields {
  message: string;
  stack: string | null;
  route: string | null;
  digest: string | null;
  userAgent: string | null;
}

const clip = (v: unknown, n: number): string | null => (typeof v === "string" && v.trim() ? v.slice(0, n) : null);

/**
 * Trims whatever arrived (a client post can send anything) to strings within the columns'
 * limits. Non-strings become null, and an empty message becomes "(no message)".
 */
export function clipError(e: Partial<Record<keyof ErrorFields, unknown>>): ErrorFields {
  return {
    message: clip(e.message, LIMITS.message) ?? "(no message)",
    stack: clip(e.stack, LIMITS.stack),
    route: clip(e.route, LIMITS.route),
    digest: clip(e.digest, LIMITS.digest),
    userAgent: clip(e.userAgent, LIMITS.userAgent),
  };
}
