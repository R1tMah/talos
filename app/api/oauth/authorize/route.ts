import { cookies } from "next/headers";
import { tickConnector } from "@/lib/onboarding/tickConnector";
import { authorizeRequest } from "@/lib/oauth/authorizeRequest";
import { backToClient } from "@/lib/oauth/backToClient";
import { clientRef } from "@/lib/oauth/clientRef";
import { oauthPage } from "@/lib/oauth/oauthPage";
import { connectSession } from "@/lib/oauth/connectSession";
import { seal } from "@/lib/oauth/seal";
import { unseal } from "@/lib/oauth/unseal";
import { createClient } from "@/utils/supabase/server";

const DISABLED = () => oauthPage("Can't connect", "This TALOS account is paused.", 403);
const AI_OFF = () => oauthPage("Can't connect", "Connecting an AI app is off for this TALOS account.", 403);
const redirect = (url: string) => new Response(null, { status: 303, headers: { location: url, "cache-control": "no-store" } });

/**
 * The OAuth authorization endpoint. Checks the request, then the TALOS session: signed out goes
 * to /login and back here (the login page keeps `next` same-site, lib/safeNext.ts); a disabled
 * account stops here; anyone else reaches the consent page (/oauth/consent), which posts the
 * decision back below. The request rides to it signed, bound to that user, for 10 minutes.
 */
export async function GET(req: Request) {
  const check = await authorizeRequest(req.url);
  if (check.kind === "page") return oauthPage("Can't connect", check.message, check.status);
  if (check.kind === "redirect") return redirect(check.url);

  const session = await connectSession();
  if (session.status === "signed_out") {
    const here = new URL(req.url);
    return redirect(new URL(`/login?next=${encodeURIComponent(here.pathname + here.search)}`, req.url).toString());
  }
  if (session.status === "disabled") return DISABLED();
  if (session.status === "ai_off") return AI_OFF();

  const r = check.request;
  const consent = await seal("consent", { cid: r.client.id, ru: r.redirectUri, cc: r.challenge, st: r.state, sc: r.scope, uid: session.userId }, 10 * 60);
  if (!consent) return oauthPage("Can't connect", "OAuth isn't configured on this server.", 503);
  return redirect(new URL(`/oauth/consent?request=${encodeURIComponent(consent)}`, req.url).toString());
}

/**
 * The consent page's Allow or Cancel. Same-origin only, and only for the user the request was
 * made for, if their account isn't disabled meanwhile. Allow issues a 5-minute code bound to the client, the redirect URI and the PKCE challenge.
 */
export async function POST(req: Request) {
  if (req.headers.get("origin") !== new URL(req.url).origin) return oauthPage("Can't connect", "This request didn't come from TALOS.", 403);
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return oauthPage("Can't connect", "This request is incomplete.", 400);
  }
  const consent = await unseal(form.get("request"), "consent");
  if (!consent) return oauthPage("Can't connect", "This request expired. Start again from the app.", 400);
  const session = await connectSession();
  if (session.status === "signed_out") return oauthPage("Can't connect", "Sign in to TALOS and start again from the app.", 401);
  if (session.status === "disabled") return DISABLED();
  if (session.status === "ai_off") return AI_OFF();
  if (session.userId !== consent.uid) return oauthPage("Can't connect", "This request was made for another sign-in. Start again from the app.", 403);

  const ru = consent.ru as string;
  const state = (consent.st as string | null) ?? null;
  if (form.get("decision") !== "allow") return redirect(backToClient(ru, { error: "access_denied", error_description: "The user declined." }, state, req.url));
  const code = await seal("code", { cid: clientRef(consent.cid as string), ru, cc: consent.cc, sc: consent.sc ?? undefined, uid: consent.uid }, 5 * 60);
  if (!code) return oauthPage("Can't connect", "OAuth isn't configured on this server.", 503);
  await tickConnector(createClient(await cookies()));
  return redirect(backToClient(ru, { code }, state, req.url));
}
