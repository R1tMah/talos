export interface SavedSpendRow {
  id: string;
  name: string;
  aliases: string[];
  amount: number | null; // null: asked each time
  category: string;
  /** The live saved meal it's linked to: logging it logs the meal too. */
  meal?: { id: string; name: string } | null;
}
