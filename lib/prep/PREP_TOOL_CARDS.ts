import type { CardDef } from "../homeCards";

/**
 * The Home cards LeetCode, System Design, AI-Assisted and Behavioral had before they became
 * sections of Preparation, rows exactly as they were. Saved picks and group stats still name
 * these rows, so they're read into Preparation's (`<tool>.<key>`, lib/homeCards.ts); the cards
 * themselves are gone (lib/MERGED_CARDS.ts). Keys are never renamed or removed.
 */
export const PREP_TOOL_CARDS = [
  { key: "leetcode", title: "LeetCode", rows: [
    { key: "week", label: "Problems this week", on: false, headline: true },
    { key: "days", label: "Days this week", on: true },
    { key: "redo", label: "Redo queue", on: true },
  ] },
  { key: "sysdesign", title: "System Design", rows: [
    { key: "mocks", label: "Mocks", on: false, headline: true },
    { key: "last", label: "Last mock", on: true },
  ] },
  { key: "aiassisted", title: "AI-Assisted", rows: [
    { key: "mocks", label: "Mocks", on: false, headline: true },
    { key: "last", label: "Last mock", on: true },
  ] },
  { key: "behavioral", title: "Behavioral", rows: [
    { key: "score", label: "Last graded score", on: false, headline: true },
    { key: "mocks", label: "Mocks", on: true },
    { key: "last", label: "Last mock", on: true },
  ] },
] as const satisfies readonly CardDef[];
