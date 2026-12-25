/**
 * How a group page offers its options: past four, pills no longer fit a phone's width and the
 * row scrolls sideways, hiding options and even the current one, so a picker button takes over.
 */
export function groupSwitchKind(options: number): "none" | "pills" | "picker" {
  if (options <= 1) return "none";
  return options <= 4 ? "pills" : "picker";
}
