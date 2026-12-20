"use client";

import { FLAGS } from "@/lib/flags";
import { useIsOwner } from "@/lib/useIsOwner";
import { useAiOff } from "@/lib/ai/useAiOff";
import { useFeatures } from "@/lib/features/useFeatures";
import { shownUnlessOff } from "@/lib/features/shownUnlessOff";
import { useWatchOn } from "@/lib/watch/useWatchOn";
import { watchInNav } from "@/lib/watch/watchInNav";
import { NAV_ITEMS } from "./TabBar";

/**
 * The main tabs this user has: Finances only while their Plaid switch isn't known to be off, Watch
 * only while they haven't turned it off (watchInNav), and
 * Chat called Quick log once their AI is known to be off (it answers from its rules alone then).
 */
export function useNavItems() {
  const features = useFeatures();
  const aiOff = useAiOff() === true;
  const finances = shownUnlessOff(features, "plaid");
  const watch = watchInNav(useIsOwner(), FLAGS.betaWatch, useWatchOn().on);
  const items = NAV_ITEMS.filter(i => (watch || i.href !== "/watch") && (finances || i.href !== "/finances"));
  return aiOff ? items.map((i) => (i.href === "/chat" ? { ...i, label: "Quick log" } : i)) : items;
}
