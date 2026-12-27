import type { Database } from "@/lib/database.types";

/** One account's live entries in one tracker, as public.owner_user_activity gives them: a count and a date, never text. */
export type ActivityRow = Database["public"]["Functions"]["owner_user_activity"]["Returns"][number];
