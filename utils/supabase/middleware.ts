import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";
import { autoSignIn } from "./autoSignIn";
import { autoSignInAllowed } from "./autoSignInAllowed";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

const PUBLIC_PAGES = new Set(["/privacy", "/terms"]);

export const updateSession = async (request: NextRequest) => {
  // Create an unmodified response
  let supabaseResponse = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  const supabase = createServerClient(
    supabaseUrl!,
    supabaseKey!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = NextResponse.next({
            request,
          })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    },
  );

  // Refreshes an expired session and writes the new cookies onto the response.
  // Without this call, the client above is created but the session never refreshes.
  const { data } = await supabase.auth.getClaims();

  // The scheduled Watch refresh has no session; the route checks its own secret.
  if (request.nextUrl.pathname === "/api/watch/refresh") return supabaseResponse;
  // Public build SHA check for PWA update detection (exposes no user data).
  if (request.nextUrl.pathname === "/api/version") return supabaseResponse;
  // Same for the Sunday email's tick.
  if (request.nextUrl.pathname === "/api/email/weekly") return supabaseResponse;
  // And the end-of-season email's (the route checks the secret, or the owner's session).
  if (request.nextUrl.pathname === "/api/email/season-end") return supabaseResponse;
  // And the future letters delivery tick.
  if (request.nextUrl.pathname === "/api/letters/deliver") return supabaseResponse;
  // And the inbox scan (application emails).
  if (request.nextUrl.pathname === "/api/inbox/scan") return supabaseResponse;
  // The daily Plaid sync job: no session; the route checks the cron secret.
  if (request.nextUrl.pathname === "/api/plaid/sync") return supabaseResponse;
  // The push notifications tick (pg_cron, every 5 minutes): the route checks the cron secret.
  if (request.nextUrl.pathname === "/api/push/tick") return supabaseResponse;
  // Plaid's webhook has no session either; the route verifies Plaid's signature.
  if (request.nextUrl.pathname === "/api/plaid/webhook") return supabaseResponse;
  // The MCP connector: no session; the route checks its ?token= (TALOS_MCP_TOKEN) or an OAuth bearer token.
  if (request.nextUrl.pathname === "/api/mcp") return supabaseResponse;
  // The connector's OAuth (Gemini): public metadata, client registration and the token endpoint
  // need no session; /api/oauth/authorize checks the session itself, to send the user to
  // /login and back with the whole request, not just the path.
  if (request.nextUrl.pathname.startsWith("/.well-known/oauth-")) return supabaseResponse;
  if (request.nextUrl.pathname.startsWith("/api/oauth/")) return supabaseResponse;
  // The Chrome extension (capture, undo): no session; the routes check its bearer token
  // (Settings > Extension) and answer the CORS preflight themselves.
  if (request.nextUrl.pathname.startsWith("/api/extension/")) return supabaseResponse;

  // The prestaging server on 3100 (npm run live) signs its only user in instead of asking.
  if (!data?.claims && autoSignInAllowed(request.nextUrl.hostname) && (await autoSignIn(supabase))) {
    if (request.nextUrl.pathname !== "/login") return supabaseResponse;
    const url = request.nextUrl.clone();
    const next = request.nextUrl.searchParams.get("next");
    url.pathname = next?.startsWith("/") && !next.startsWith("//") ? next : "/";
    url.search = "";
    const redirect = NextResponse.redirect(url);
    supabaseResponse.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  }

  // Signed out: API calls get a plain 401; pages redirect to the login page.
  if (!data?.claims && request.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  // The privacy policy and terms are public: Google's consent screen links to them.
  if (PUBLIC_PAGES.has(request.nextUrl.pathname)) return supabaseResponse;
  if (!data?.claims && request.nextUrl.pathname !== "/login") {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(request.nextUrl.pathname)}`;
    return NextResponse.redirect(url);
  }

  return supabaseResponse
};
