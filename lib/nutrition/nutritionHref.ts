export type NutritionTab = "log" | "library" | "trends";
export type LibraryShow = "all" | "meals" | "foods" | "recent";

/** The address of one of Nutrition's tabs. `date` opens Food log on that day; `show` picks Food library's segment; `week` (a Monday) opens Trends on that week. */
export function nutritionHref(tab: NutritionTab, opts: { show?: LibraryShow; date?: string; week?: string } = {}): string {
  if (tab === "library") return opts.show && opts.show !== "all" ? `/tabs/nutrition/library?show=${opts.show}` : "/tabs/nutrition/library";
  if (tab === "trends") return opts.week ? `/tabs/nutrition/trends?week=${opts.week}` : "/tabs/nutrition/trends";
  return opts.date ? `/tabs/nutrition?date=${opts.date}` : "/tabs/nutrition";
}
