import { DEFAULT_SPEND_CATEGORIES } from "@/lib/spending";

/** spend_categories as the migration seeds it, for fake databases. */
export const spendCategoryRows = () =>
  Object.entries(DEFAULT_SPEND_CATEGORIES).map(([key, name], i) => ({ id: `cat-${key}`, name, key, position: i + 1, deleted_at: null as string | null }));
