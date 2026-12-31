// Shared setup for the agent API routes: the signed-in user's session, settings, saved meals
// and the proposal store. Runs as that user, so RLS applies to everything.

import { cookies } from "next/headers";
import { accountAccess } from "@/lib/access/accountAccess";
import { clockIn, logicalDateIn } from "@/lib/date";
import { loadOwnerList } from "@/lib/loadOwnerList";
import { createClient } from "@/utils/supabase/server";
import type { Propose } from "./run";
import type { Ctx } from "./tools/Ctx";
import type { Db } from "./tools/Db";
import type { Resolved } from "./tools/Resolved";
import type { Feature } from "@/lib/features/Feature";

/**
 * The signed-in user's Supabase client and id, or null when no one is signed in or the owner
 * has disabled the account. A disabled user's JWT stays valid until it expires (up to an hour),
 * so the account_access read is what stops chat, scans and the other paid routes at once. An
 * unreadable row refuses too, for everyone but the owner.
 */
export async function sessionUser(): Promise<{ db: Db; userId: string } | null> {
  const db = createClient(await cookies());
  const { data } = await db.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) return null;
  try {
    if ((await accountAccess(db, userId)).disabledAt) return null;
  } catch (e) {
    console.error("session:", e instanceof Error ? e.message : e);
    return null;
  }
  return { db, userId };
}

/** The signed-in user's Supabase client (RLS: their rows only), or null when no one is signed in. */
export async function userDb(): Promise<Db | null> {
  return (await sessionUser())?.db ?? null;
}

export async function loadCtx(db: Db, text: string): Promise<{ ctx: Ctx; threshold: number } | null> {
  const [settings, meals, foods, items, spends, categories, statuses, experienceCategories, features, owner, journals] = await Promise.all([
    db.from("settings").select("timezone, confidence_threshold, archived_tabs").eq("id", 1).single(),
    db.from("saved_meals").select("id, name, aliases, portion_unit, price").is("deleted_at", null).order("name"),
    db.from("foods").select("id, name, aliases, serving_unit").is("deleted_at", null).order("name"),
    db.from("saved_meal_items").select("saved_meal_id, food_id, servings").is("deleted_at", null).order("created_at"),
    db.from("saved_spends").select("id, name, aliases, amount, category, meal_id").is("deleted_at", null).order("name"),
    loadOwnerList(db, "spend"),
    loadOwnerList(db, "status"),
    loadOwnerList(db, "experience"),
    db.from("user_features").select("feature").eq("enabled", true),
    db.rpc("is_owner"),
    db.from("journals").select("id, name").is("deleted_at", null).order("position").order("id"),
  ]);
  if (settings.error || meals.error || foods.error || items.error) return null;
  // Saved meals and saved spendings linked to each other (logging either logs both). A link to
  // a deleted meal is dormant, so only live meals count.
  const spendRows = spends.data ?? [];
  const mealName = new Map(meals.data.map((m) => [m.id, m.name]));
  const linked = (id: string) => spendRows.find((s) => s.meal_id === id);
  // Saved spendings are a nice-to-have for chat: if they can't be read, chat still works without them.
  return {
    threshold: Number(settings.data.confidence_threshold),
    ctx: {
      db,
      text,
      today: logicalDateIn(settings.data.timezone),
      clock: clockIn(settings.data.timezone),
      meals: meals.data.map((m) => ({
        id: m.id, name: m.name, aliases: m.aliases, unit: m.portion_unit, price: m.price == null ? null : Number(m.price),
        spend: ((s) => (s ? { id: s.id, name: s.name, amount: s.amount == null ? null : Number(s.amount), category: s.category } : null))(linked(m.id)),
        items: items.data.filter((i) => i.saved_meal_id === m.id).map((i) => ({ foodId: i.food_id, servings: Number(i.servings) })),
      })),
      foods: foods.data.map((f) => ({ id: f.id, name: f.name, aliases: f.aliases, unit: f.serving_unit })),
      savedSpends: spendRows.map((s) => ({
        id: s.id, name: s.name, aliases: s.aliases, amount: s.amount == null ? null : Number(s.amount), category: s.category,
        meal: s.meal_id && mealName.has(s.meal_id) ? { id: s.meal_id, name: mealName.get(s.meal_id)! } : null,
      })),
      archived: new Set(settings.data.archived_tabs),
      owner: !owner.error && owner.data === true,
      // Unread, no switched tool is offered (commit checks again either way).
      features: new Set((features.data ?? []).map((f) => f.feature as Feature)),
      // Unread, chat offers the starting list (log_spending's commit still checks in the database).
      ...(categories ? { spendCategories: categories } : {}),
      ...(statuses ? { statuses } : {}),
      ...(experienceCategories ? { experienceCategories } : {}),
      ...(journals.data ? { customJournals: journals.data.map((j) => ({ id: j.id, name: j.name })) } : {}),
    },
  };
}

/**
 * Proposals for one message. `option` marks a "pick one" reading, used to track corrections.
 * `prepare` changes what's stored (Chat and end of day seal journal text with sealProposal).
 */
export function proposer(db: Db, messageId: string | null, prepare?: (tool: string, resolved: Resolved) => Promise<Resolved>): Propose {
  return async (tool: string, resolved: Resolved, option = false) => {
    const { data, error } = await db
      .from("pending_proposals")
      .insert({ tool, args: { ...(prepare ? await prepare(tool, resolved) : resolved), _option: option }, message_id: messageId })
      .select("id")
      .single();
    if (error) throw error;
    return data.id;
  };
}
