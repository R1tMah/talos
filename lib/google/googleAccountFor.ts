import { serviceClientFor } from "@/utils/supabase/serviceClientFor";
import type { GoogleAccount } from "./GoogleAccount";

/** A user's Google, through the service role on their behalf. Throws when SUPABASE_JWT_SIGNING_KEY isn't set. */
export const googleAccountFor = (userId: string): GoogleAccount => ({ admin: serviceClientFor(userId), userId });
