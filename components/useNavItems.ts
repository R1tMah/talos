"use client";

import { FLAGS } from "@/lib/flags";
import { useIsOwner } from "@/lib/useIsOwner";
import { useFeatures } from "@/lib/features/useFeatures";
import { shownUnlessOff } from "@/lib/features/shownUnlessOff";
import { NAV_ITEMS } from "./TabBar";

/**
 * The main tabs this user has. Finances stays visible until the Plaid switch is known to be off.
 */
export function useNavItems() {
  const features = useFeatures();
  const finances = shownUnlessOff(features, "plaid");
  const watch = useIsOwner() === true || FLAGS.betaWatch;
  return NAV_ITEMS.filter(i => (watch || i.href !== "/watch") && (finances || i.href !== "/finances"));
}
