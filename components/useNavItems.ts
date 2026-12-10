"use client";

import { useFeatures } from "@/lib/features/useFeatures";
import { shownUnlessOff } from "@/lib/features/shownUnlessOff";
import { NAV_ITEMS } from "./TabBar";

/** The main tabs this user has: Finances only while their Plaid switch isn't known to be off. */
export function useNavItems() {
  const features = useFeatures();
  const finances = shownUnlessOff(features, "plaid");
  return finances ? NAV_ITEMS : NAV_ITEMS.filter((i) => i.href !== "/finances");
}
