import { createAdminClient } from "@/utils/supabase/admin";
import { accountAccess } from "./accountAccess";
import { tokenAllowed } from "./tokenAllowed";

/**
 * Whether a connector token (OAuth access or refresh) issued at `issuedAtMs` may still act for
 * `userId`. The tokens are stateless, so this read is what makes Settings > Users' Revoke and
 * Disable take effect before they expire. Refused when the row can't be read.
 */
export async function connectorAllowed(userId: string, issuedAtMs: number | undefined): Promise<boolean> {
  const admin = createAdminClient();
  if (!admin) return false;
  try {
    return tokenAllowed(await accountAccess(admin, userId), issuedAtMs);
  } catch (e) {
    console.error("connector access:", e instanceof Error ? e.message : e);
    return false;
  }
}
