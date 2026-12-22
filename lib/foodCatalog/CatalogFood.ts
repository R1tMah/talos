export interface CatalogFood {
  /** A USDA fdcId, or an Open Food Facts barcode, kept a string because barcodes can start with 0. */
  id: number | string;
  name: string;
  brand: string | null;
  servingSize: string;
  calories: number | null;
  carbs_g?: number | null;
  fat_g?: number | null;
  protein_g: number | null;
  basis: "Package label" | "Calculated from USDA values" | "Generic USDA estimate" | "Package label required" | "Calculated from Open Food Facts values";
  source: "USDA Branded Foods" | "USDA FoodData Central" | "Open Food Facts";
  /** A generic USDA food's household portions, best first. The values above are for servingSize, so rescale by grams. */
  portions?: CatalogPortion[];
}

export interface CatalogPortion {
  label: string;
  grams: number;
}
