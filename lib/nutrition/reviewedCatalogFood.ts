/** The Review food sheet's values per serving, in a label's shape (blank carbs or fat stay unknown). */
export function reviewedCatalogFood(v: Record<string, unknown>) {
  return {
    name: String(v.name),
    servingSize: String(v.servingSize),
    calories: Number(v.cal),
    protein_g: Number(v.p),
    carbs_g: (v.carbs as number | null) ?? null,
    fat_g: (v.fat as number | null) ?? null,
  };
}
