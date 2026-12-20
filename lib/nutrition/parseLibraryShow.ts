import type { LibraryShow } from "./nutritionHref";

export const parseLibraryShow = (v: unknown): LibraryShow => (v === "meals" || v === "foods" || v === "recent" ? v : "all");
