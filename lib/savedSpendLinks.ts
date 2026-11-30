// Saved spendings and saved meals, linked (20261201100000_saved_spend_links.sql): logging
// either one logs both. Plain helpers shared by the Spending tab, Home, the Nutrition tab
// and chat. No "use client": chat's tools import these on the server.

import type { SpendCategory } from "./spending";

/** Every typed word appears in the name or one of the aliases (case ignored). */
export function matchesSaved(s: { name: string; aliases: string[] }, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = [s.name, ...s.aliases].join(" ").toLowerCase();
  return words.every((w) => hay.includes(w));
}

/** What logging a meal also spends: its linked saved spending, else its own price. */
export type MealSpend =
  | { kind: "linked"; name: string; category: string; amount: number }
  | { kind: "ask"; name: string; category: string } // linked, no saved amount: asked each time
  | { kind: "price"; amount: number }
  | null;

export interface LinkedSpend {
  id: string;
  name: string;
  amount: number | null;
  category: string;
}

const cents = (n: number) => Math.max(0.01, Math.round(n * 100) / 100);

/**
 * Mirrors log_saved_meal: the linked saved spending wins over the meal's price. `each` is a
 * one-off amount per portion (asked for when the saved spending has none).
 */
export function mealSpend(meal: { price?: number | null; spend?: LinkedSpend | null }, portions: number, each?: number | null): MealSpend {
  if (meal.spend) {
    const per = each ?? meal.spend.amount;
    if (per == null) return { kind: "ask", name: meal.spend.name, category: meal.spend.category };
    return { kind: "linked", name: meal.spend.name, category: meal.spend.category, amount: cents(per * portions) };
  }
  if (meal.price != null) return { kind: "price", amount: cents((each ?? meal.price) * portions) };
  return null;
}

/** The saved-spending form's starting values from a logged spending entry ("Save this"). */
export function savedFromEntry(e: { what: string; amount: number; category: SpendCategory }) {
  return { name: e.what.trim(), amount: e.amount, category: e.category, aliases: "", meal: NO_MEAL };
}

/**
 * The link an edit sends: undefined (keep what's stored) when the picker still shows the
 * current live link, so an edit never clears a dormant link to a deleted meal; else the pick.
 */
export const linkToSend = (picked: string | null, was: { mealId: string | null } | null): string | null | undefined =>
  was && picked === was.mealId ? undefined : picked;

/** The "no meal" choice in the link pickers. */
export const NO_MEAL = "None";

/**
 * A select's options for a list of names, plus "None". Names are unique (case ignored) in
 * both tables, so the picked name finds its row.
 */
export const linkOptions = (names: string[]) => [NO_MEAL, ...names];

export function pickByName<T extends { name: string }>(rows: T[], picked: unknown): T | null {
  return typeof picked === "string" && picked !== NO_MEAL ? (rows.find((r) => r.name === picked) ?? null) : null;
}

/**
 * Linking a saved spending with no amount to a meal that has a price: the price to offer as
 * its amount (the link replaces the meal's price while it lasts). Null when there's nothing
 * to offer. Never applied without the owner saying so.
 */
export const priceToOffer = (amount: number | null, mealPrice: number | null | undefined) =>
  amount == null && mealPrice != null ? mealPrice : null;
