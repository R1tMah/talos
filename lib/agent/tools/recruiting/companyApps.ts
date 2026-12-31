import type { Db } from "../Db";

/**
 * A company's live applications, newest applied first: the company matched by name,
 * ignoring case. Shared with the Claude connector (lib/connector/recruiting.ts), which
 * needs the read error as well. Named columns: chat never reads job descriptions.
 */
export function companyApps(db: Db, company: string) {
  return db.from("applications").select("id, company, position, applied_date, status, resume_name, created_at, deleted_at")
    .is("deleted_at", null).ilike("company", company.trim())
    .order("applied_date", { ascending: false });
}
