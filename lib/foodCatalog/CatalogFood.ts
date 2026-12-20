export interface CatalogFood {
  id: number;
  name: string;
  brand: string | null;
  servingSize: string;
  calories: number | null;
  carbs_g?: number | null;
  fat_g?: number | null;
  protein_g: number | null;
  basis: "Package label" | "Calculated from USDA values" | "Generic USDA estimate" | "Package label required";
  source: "USDA Branded Foods" | "USDA FoodData Central";
}
