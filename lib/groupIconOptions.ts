import type { GroupIconName } from "./groupIconNames";

/**
 * What each group icon is called in the picker, and the words that find it, so typing what the
 * group is for ("food", "gym", "money") turns up the right icon without knowing its name.
 * A Record, so an icon added to GROUP_ICON_NAMES without a name here fails to compile.
 */
export const GROUP_ICON_OPTIONS: Record<GroupIconName, { label: string; words: string[] }> = {
  grid: { label: "Grid", words: ["default", "general", "misc", "everything"] },
  scale: { label: "Scale", words: ["weight", "body", "health", "weigh-in"] },
  dumbbell: { label: "Dumbbell", words: ["lifts", "gym", "workout", "strength", "fitness"] },
  utensils: { label: "Fork & knife", words: ["food", "nutrition", "meals", "eating", "diet", "calories"] },
  run: { label: "Runner", words: ["running", "runs", "cardio", "exercise", "fitness"] },
  briefcase: { label: "Briefcase", words: ["work", "job", "career", "recruiting", "applications", "interviews"] },
  book: { label: "Book", words: ["journal", "journals", "reading", "notes", "writing", "diary"] },
  star: { label: "Star", words: ["favorites", "recommendations", "experiences", "highlights"] },
  chess: { label: "Chess piece", words: ["chess", "games", "strategy"] },
  cap: { label: "Graduation cap", words: ["learning", "school", "study", "education", "class"] },
  calendar: { label: "Calendar", words: ["schedule", "dates", "events", "plans", "seasons"] },
  bell: { label: "Bell", words: ["reminders", "alerts", "notifications"] },
  mail: { label: "Envelope", words: ["letters", "email", "messages", "mail"] },
  globe: { label: "Globe", words: ["web", "site", "travel", "world", "portfolio"] },
  code: { label: "Code", words: ["programming", "leetcode", "software", "coding", "dev"] },
  nodes: { label: "Network", words: ["system design", "graph", "connections", "diagram"] },
  sparkles: { label: "Sparkles", words: ["ai", "ideas", "content", "creative", "magic"] },
  wallet: { label: "Wallet", words: ["money", "finances", "spending", "budget"] },
  list: { label: "List", words: ["checklist", "tasks", "todo", "resume"] },
  home: { label: "House", words: ["home", "life", "personal", "family"] },
};
