/** Where a hidden tracker goes back to: its own group as it was, a section on its own, or a group. */
export type RestoreTarget = "stay" | "main" | "once" | { group: string };
