const NUTRITION_CARDS = ["nutrition", "meals", "foods"];

/** The Food library already switches between saved meals and foods within Nutrition. */
export function groupNavigationCard(card: string, shown: readonly string[]): string {
  if (!NUTRITION_CARDS.includes(card)) return card;
  if (shown.includes("nutrition")) return "nutrition";
  return shown.find((member) => NUTRITION_CARDS.includes(member)) ?? card;
}
