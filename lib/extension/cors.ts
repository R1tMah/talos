// CORS for /api/extension/*: the popup calls from a chrome-extension:// origin. Only that
// scheme is allowed (or, with TALOS_EXTENSION_ID set, only that one extension's id). No
// wildcard, and no credentials: the token travels in the Authorization header, never a cookie.

/** A Chrome extension origin: chrome-extension:// and a 32-letter id (letters a to p). */
const EXTENSION_ORIGIN = /^chrome-extension:\/\/([a-p]{32})$/;

export function allowedOrigin(origin: string | null, pinnedId: string | undefined = process.env.TALOS_EXTENSION_ID): boolean {
  if (!origin) return false;
  const m = origin.match(EXTENSION_ORIGIN);
  if (!m) return false;
  const pinned = pinnedId?.trim();
  return !pinned || m[1] === pinned;
}

export function corsHeaders(origin: string | null, pinnedId?: string): Record<string, string> {
  const base: Record<string, string> = { Vary: "Origin" };
  if (!allowedOrigin(origin, pinnedId ?? process.env.TALOS_EXTENSION_ID)) return base;
  return {
    ...base,
    "Access-Control-Allow-Origin": origin as string,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, content-type",
    "Access-Control-Max-Age": "600",
  };
}

/** The answer to a preflight: 204 with the headers for an extension origin, 403 for anything else. */
export function preflight(req: Request): Response {
  const origin = req.headers.get("origin");
  return new Response(null, { status: allowedOrigin(origin) ? 204 : 403, headers: corsHeaders(origin) });
}
