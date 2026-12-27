import type { Database } from "@/lib/database.types";

/** One account as public.owner_user_overview gives it: access flags and Claude usage since `p_since`. */
export type OverviewUser = Database["public"]["Functions"]["owner_user_overview"]["Returns"][number];
