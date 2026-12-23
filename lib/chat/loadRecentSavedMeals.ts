import type { createClient } from "@/utils/supabase/client";

export async function loadRecentSavedMeals(db: ReturnType<typeof createClient>) {
  const [meals, legacy] = await Promise.all([
    db.from("saved_meals").select("name, food_log(created_at)").is("deleted_at", null)
      .is("food_log.deleted_at", null)
      .order("created_at", { ascending: false, referencedTable: "food_log" }).limit(1, { referencedTable: "food_log" })
      .order("name").order("id"),
    db.from("food_log").select("saved_meal_name, created_at").is("deleted_at", null)
      .is("saved_meal_id", null).not("saved_meal_name", "is", null)
      .order("created_at", { ascending: false }).order("id").limit(20),
  ]);
  const legacyUse = new Map<string, number>();
  for (const entry of legacy.data ?? []) {
    const name = entry.saved_meal_name?.trim().toLowerCase();
    if (name && !legacyUse.has(name)) legacyUse.set(name, Date.parse(entry.created_at));
  }

  return (meals.data ?? [])
    .map(({ name, food_log }) => ({
      name,
      lastUsed: Math.max(Date.parse(food_log[0]?.created_at ?? "1970-01-01"), legacyUse.get(name.trim().toLowerCase()) ?? 0),
    }))
    .sort((a, b) => b.lastUsed - a.lastUsed);
}
