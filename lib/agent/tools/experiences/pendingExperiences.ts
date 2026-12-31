import type { Db } from "../Db";
import type { PendingExp } from "./PendingExp";

export async function pendingExperiences(db: Db): Promise<PendingExp[]> {
  const { data } = await db.from("life_experiences").select("id, title, category, recommended_by").eq("status", "pending").is("deleted_at", null);
  return data ?? [];
}
