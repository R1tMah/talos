import type { GroupIconName } from "@/lib/groupIconNames";
import type { Intent } from "./types";

/**
 * "What areas of your life would you like to track?", in the screen's order. `tabs` are what each
 * area turns on: Seasons and Reminders are always on (they aren't in ARCHIVABLE), so on the tracker
 * picker only the others show as picked. The keys are stored (onboarding.intents) from when this
 * asked "What brings you here?", and read by the season step's placeholders and the tracker picker's first picks:
 * relabel freely, but don't rename them. Only areas whose trackers every account has belong here,
 * so no Finances.
 */
export const INTENT_OPTIONS: readonly { key: Intent; label: string; icon: GroupIconName; description: string; tabs: readonly string[] }[] = [
  {
    key: "shape", label: "Health & fitness", icon: "dumbbell", tabs: ["weight", "nutrition", "lifts"],
    description: "Weight, Nutrition and Lifts: weigh-ins, calories and protein, and workouts.",
  },
  {
    key: "job", label: "Career", icon: "briefcase", tabs: ["applications", "callbacks", "leetcode"],
    description: "Applications, Callbacks and LeetCode: jobs applied to, interviews, and practice problems.",
  },
  {
    key: "journal", label: "Personal life", icon: "book", tabs: ["personal"],
    description: "Personal Journal: entries in your own words.",
  },
  {
    key: "habits", label: "Habits & routines", icon: "bell", tabs: ["reminders"],
    description: "Reminders, always on: tell Chat \"remind me to…\" and they sit at the top of Home.",
  },
  {
    key: "other", label: "Something else", icon: "grid", tabs: [],
    description: "Say what in a few words. Turns nothing on: you pick trackers in a later step.",
  },
];
