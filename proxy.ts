import { type NextRequest, NextResponse } from "next/server";
import { updateSession } from "@/utils/supabase/middleware";

export async function proxy(request: NextRequest) {
  // Public build SHA check for PWA update detection; avoids racing session refresh on resume.
  if (request.nextUrl.pathname === "/api/version") return NextResponse.next();
  return updateSession(request);
}

export const config = {
  // Skip static assets, icons and the service worker (the browser re-fetches it to check
  // for updates, and a lapsed session mustn't turn that into a redirect); run on everything else.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|apple-icon|manifest.webmanifest|sw\\.js|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
