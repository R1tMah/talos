import type { Json } from "@/lib/database.types";

/** Arguments after code checks: everything a commit needs. Stored in pending_proposals. */
export type Resolved = { [key: string]: Json };
