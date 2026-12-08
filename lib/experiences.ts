// Recommendations & Experiences: things people recommend (pending) and the archive of ones
// done (completed). Pure: the Supabase side is lib/experiencesData.ts.

import { startingRows, type ListRow } from "./ownerLists";

/** The starting categories, in display order. The owner can rename, remove, reorder and add their own (experience_categories). */
export const DEFAULT_EXPERIENCE_CATEGORIES = [
  "Books", "Podcasts", "Movies & TV", "Music", "Restaurants & Dining", "Travel Experiences",
  "Physical Hobbies", "Wellness Routines", "Career Strategies", "Financial Vehicles",
] as const;

export const DEFAULT_EXPERIENCE_ROWS: ListRow[] = startingRows(DEFAULT_EXPERIENCE_CATEGORIES);

export interface Experience {
  id: string;
  title: string;
  category: string;
  recommendedBy: string | null;
  status: "pending" | "completed";
  createdAt: string;
  completedAt: string | null;
  note: string | null;
  rating: number | null;
}

/**
 * Items grouped by category, skipping empty ones: in the owner's order (a removed category
 * keeps its place while items still carry it), then any category the list doesn't have.
 */
export function byCategory(items: readonly Experience[], list: readonly ListRow[] = DEFAULT_EXPERIENCE_ROWS): { category: string; items: Experience[] }[] {
  const order = [...new Set([...list.map((c) => c.name), ...items.map((i) => i.category)])];
  return order.map((category) => ({ category, items: items.filter((i) => i.category === category) })).filter((g) => g.items.length);
}
