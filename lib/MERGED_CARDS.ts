/**
 * Cards that became part of another card, and the card they're in now. Saved orders and groups
 * still name the old ids; they're read as the new one (lib/mergeCardIds.ts, lib/mergeGroupCards.ts)
 * and the next save writes it. Documents and the four Resume screens are compartments of one
 * Resume page; LeetCode and the three mock trackers are sections of Preparation, whose card
 * carries their rows (lib/prep/PREP_TOOL_CARDS.ts).
 */
export const MERGED_CARDS: Readonly<Record<string, string>> = {
  documents: "resume",
  "resume-base": "resume",
  "resume-bank": "resume",
  "resume-templates": "resume",
  "resume-files": "resume",
  leetcode: "prep",
  sysdesign: "prep",
  aiassisted: "prep",
  behavioral: "prep",
};
