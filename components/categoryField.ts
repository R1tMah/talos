import type { Field } from "@/components/FormSheet";
import { spendCategoriesApi } from "@/lib/spendCategoriesApi";
import { liveCategories, type SpendCategoryRow } from "@/lib/spending";

/** The spending category picker: the owner's live categories, and "New category…" to add one and pick it. */
export const categoryField = (list: SpendCategoryRow[]): Field => ({
  name: "category",
  label: "Category",
  type: "select",
  options: liveCategories(list),
  addOption: {
    label: "New category…",
    placeholder: "Category name",
    add: async (name) => {
      const out = await spendCategoriesApi.add(name);
      // One the owner already has (any case) is just picked.
      if (out.status === "saved" || out.status === "conflict") return { name: out.name };
      return { error: out.status === "invalid" ? "Use up to 40 characters." : "Couldn't add it." };
    },
  },
});
