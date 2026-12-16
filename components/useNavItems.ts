"use client";

import { useAiOff } from "@/lib/ai/useAiOff";
import { useFeatures } from "@/lib/features/useFeatures";
import { shownUnlessOff } from "@/lib/features/shownUnlessOff";
import { NAV_ITEMS } from "./TabBar";

/**
 * The main tabs this user has: Finances only while their Plaid switch isn't known to be off, and
 * Chat called Quick log once their AI is known to be off (it answers from its rules alone then).
 */
export function useNavItems() {
  const features = useFeatures();
  const aiOff = useAiOff() === true;
  const finances = shownUnlessOff(features, "plaid");
  const items = finances ? NAV_ITEMS : NAV_ITEMS.filter((i) => i.href !== "/finances");
  return aiOff ? items.map((i) => (i.href === "/chat" ? { ...i, label: "Quick log" } : i)) : items;
}
