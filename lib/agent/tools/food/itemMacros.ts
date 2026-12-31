import { g } from "../g";

export const itemMacros = (row: Record<string, unknown>) => `${g(row.amount)} ${row.unit} · ${row.calories} cal · ${g(row.protein_g)} g protein`;
