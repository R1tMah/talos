export type DashboardCardAction =
  | "earlier"
  | "later"
  | "editGroup"
  | "addToGroup"
  | "customize"
  | "moveToOnce"
  | "moveToDashboard"
  | "archive"
  | "ungroup";

/**
 * What a card's ⋯ menu offers while editing the dashboard, in the order it lists them: only what
 * applies to that card. Groups never nest, so a group card can't join one; a lone tracker can join
 * a group when there is one, or start one with another card (`canGroup`).
 */
export function dashboardCardMenu(card: {
  section: "main" | "once";
  index: number;
  count: number;
  isGroup: boolean;
  /** A tracker that can be in a group, and some group exists or another card could join it. */
  canGroup: boolean;
  /** Its stats can be picked: a group, or a card with rows to choose from (and picks that loaded). */
  customizable: boolean;
  archivable: boolean;
}): DashboardCardAction[] {
  const actions: DashboardCardAction[] = [];
  if (card.isGroup) actions.push("editGroup");
  else if (card.canGroup) actions.push("addToGroup");
  if (card.customizable) actions.push("customize");
  if (card.index > 0) actions.push("earlier");
  if (card.index < card.count - 1) actions.push("later");
  actions.push(card.section === "main" ? "moveToOnce" : "moveToDashboard");
  if (card.isGroup) actions.push("ungroup");
  else if (card.archivable) actions.push("archive");
  return actions;
}
