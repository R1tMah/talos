// Shared setup for the /api/plaid routes: the Plaid switch check and the server-side clients.

import { NextResponse } from "next/server";
import type { PlaidApi } from "plaid";
import { featureSession } from "@/lib/features/featureSession";
import { createAdminClient } from "@/utils/supabase/admin";
import { plaidClient, plaidEnv, type PlaidEnv } from "./client";

type Ready = { admin: NonNullable<ReturnType<typeof createAdminClient>>; plaid: PlaidApi; env: PlaidEnv };

/** The service-role client and Plaid, or the error response to return instead. */
export function clients(): Ready | NextResponse {
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "SUPABASE_SECRET_KEY is not set" }, { status: 500 });
  const plaid = plaidClient();
  const env = plaidEnv();
  if (!plaid || !env) return NextResponse.json({ error: "Plaid is not configured" }, { status: 500 });
  return { admin, plaid, env };
}

/** Same as clients(), and whose: for routes a signed-in user calls with their Plaid switch on. */
export async function userClients(): Promise<(Ready & { userId: string }) | NextResponse> {
  const s = await featureSession("plaid");
  if (s instanceof NextResponse) return s;
  const c = clients();
  return c instanceof NextResponse ? c : { ...c, userId: s.userId };
}

export const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);
