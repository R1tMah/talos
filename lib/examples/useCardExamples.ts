"use client";

import { useContext } from "react";
import { logicalToday } from "../date";
import type { useCardRows } from "../useCardRows";
import { ExamplesContext } from "./ExamplesContext";
import { exampleOf } from "./exampleOf";
import type { ShownExample } from "./ShownExample";

/**
 * Each card's example (lib/examples/exampleOf.ts), or null everywhere but inside ExamplesContext,
 * which only onboarding's dashboard provides. Display only: what it returns goes to a card's
 * props, never into the dashboard draft or any save.
 */
export function useCardExamples(reads: ReturnType<typeof useCardRows>): ((card: string) => ShownExample | null) | null {
  const on = useContext(ExamplesContext);
  if (!on) return null;
  const today = logicalToday();
  return (card) => exampleOf(card, reads, today);
}
