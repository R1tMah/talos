import type { Database } from "@/lib/database.types";

// Only these columns: chat never reads an application's job description (see appsFor).
export type AppRow = Pick<Database["public"]["Tables"]["applications"]["Row"], "id" | "company" | "position" | "applied_date" | "status" | "resume_name" | "created_at" | "deleted_at">;
