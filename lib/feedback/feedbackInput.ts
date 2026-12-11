/** A row for public.feedback, cut to the table's limits. */
export interface FeedbackRow {
  message: string;
  path: string | null;
  user_agent: string | null;
}

export const MESSAGE_MAX = 4000;

/**
 * Reads POST /api/feedback's body. The message is required and kept as typed (a long one is an
 * error, not quietly cut, so nothing the sender wrote is lost). The page is reduced to its path:
 * a query string can carry a token or a search the sender didn't mean to share. The user agent
 * is clipped, since it's only there to tell devices apart.
 */
export function feedbackInput(body: unknown, userAgent: string | null): FeedbackRow | { error: string } {
  const b = (body && typeof body === "object" ? body : {}) as { message?: unknown; path?: unknown };
  const message = typeof b.message === "string" ? b.message.trim() : "";
  if (!message) return { error: "Write something first." };
  if (message.length > MESSAGE_MAX) return { error: `Keep it under ${MESSAGE_MAX.toLocaleString("en-US")} characters.` };
  return { message, path: pagePath(b.path), user_agent: userAgent ? userAgent.slice(0, 300) : null };
}

function pagePath(p: unknown): string | null {
  if (typeof p !== "string" || !p.startsWith("/") || p.startsWith("//")) return null;
  const path = p.split(/[?#]/)[0];
  return path.length <= 300 ? path : null;
}
