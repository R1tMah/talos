import { createServerClient, parseCookieHeader } from "@supabase/ssr";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Cookies = { name: string; value: string }[];

/** The signed-in user's id from the session cookies, verified the way the proxy does it. */
async function claimsSub(cookies: Cookies): Promise<unknown> {
  const db = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    // Read-only: a refreshed session here would have nowhere to go.
    cookies: { getAll: () => cookies, setAll: () => {} },
  });
  const { data } = await db.auth.getClaims();
  return data?.claims?.sub;
}

/**
 * Whose request an error happened in, from its Cookie header, for app_errors.user_id. Null
 * when signed out, when the session doesn't verify, or when finding out takes longer than
 * `timeoutMs`: an error report is never held up or broken by working out its user.
 */
export async function sessionUser(cookieHeader: string | string[] | null | undefined, readSub = claimsSub, timeoutMs = 1500): Promise<string | null> {
  const header = Array.isArray(cookieHeader) ? cookieHeader.join("; ") : cookieHeader;
  if (!header) return null;
  const cookies = parseCookieHeader(header).map((c) => ({ name: c.name, value: c.value ?? "" }));
  if (!cookies.some((c) => c.name.startsWith("sb-"))) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const sub = await Promise.race([
      readSub(cookies),
      new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), timeoutMs); }),
    ]);
    return typeof sub === "string" && UUID.test(sub) ? sub : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
