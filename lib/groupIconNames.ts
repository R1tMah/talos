/** The icons a group can wear: names stored in tracker_groups.icon, drawn by components/GroupIcon.tsx. */
export const GROUP_ICON_NAMES = [
  "grid", "scale", "dumbbell", "utensils", "run", "briefcase", "book", "star", "chess", "cap",
  "calendar", "bell", "mail", "globe", "code", "nodes", "sparkles", "wallet", "list", "home",
] as const;

export type GroupIconName = (typeof GROUP_ICON_NAMES)[number];
