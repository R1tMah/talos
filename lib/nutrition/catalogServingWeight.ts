/** The weight or volume a catalog serving starts with ("30 g (2 tbsp)" is 30 g), or null when it has none. */
export function catalogServingWeight(servingSize: string): { amount: number; unit: "g" | "mL" } | null {
  const m = servingSize.match(/^\s*(\d+(?:\.\d+)?)\s*(g|mL)\b/i);
  const amount = m ? Number(m[1]) : NaN;
  if (!m || !(amount > 0)) return null;
  return { amount, unit: m[2].toLowerCase() === "g" ? "g" : "mL" };
}
