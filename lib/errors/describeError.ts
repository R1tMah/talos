/** A thrown value's message, stack and Next's digest, whatever was thrown. */
export function describeError(e: unknown): { message: string; stack: string | null; digest: string | null } {
  const o = typeof e === "object" && e !== null ? (e as { message?: unknown; stack?: unknown; digest?: unknown }) : null;
  const message = o && typeof o.message === "string" ? o.message : typeof e === "string" ? e : (() => {
    try {
      return JSON.stringify(e) ?? String(e);
    } catch {
      return String(e);
    }
  })();
  return {
    message,
    stack: o && typeof o.stack === "string" ? o.stack : null,
    digest: o && o.digest != null ? String(o.digest) : null,
  };
}
