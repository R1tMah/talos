import type { Db } from "../Db";

/** The open "to apply" entry for a company and role (both by name, ignoring case), if any. */
export async function reminderFor(db: Db, company: string, position: string) {
  const { data } = await db.from("open_application_reminders").select("id, company, position").ilike("company", company.trim()).ilike("position", position.trim());
  return data?.[0] ?? null;
}
