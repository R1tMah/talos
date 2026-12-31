export type RpcOut = {
  status?: string; row?: Record<string, unknown>; action_id?: string | null; existing?: Record<string, unknown>;
  /** log_saved_meal on a priced or linked meal: the spending row it also logged. */
  spending?: Record<string, unknown> | null; spending_action_id?: string | null;
  /** log_saved_meal: the linked saved spending, when it has no amount and none was given (so no spending was logged). */
  spend_missing?: Record<string, unknown> | null;
  /** log_saved_meal: where its spending came from, the linked saved spending or the meal's price. */
  spend_source?: "link" | "price" | null;
  /** log_saved_spend linked to a meal: the food entry it also logged (action_id is then that entry's, which undoes both). */
  food?: Record<string, unknown> | null; food_action_id?: string | null;
};
