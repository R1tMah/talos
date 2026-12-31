import { g } from "../g";

/** "Chipotle Side Tortilla × 2 serving: 640 cal, 16 g protein" from a food_log row. */
export const itemLabel = (row: Record<string, unknown>) => `${row.description} × ${g(row.amount)} ${row.unit}: ${row.calories} cal, ${g(row.protein_g)} g protein`;
