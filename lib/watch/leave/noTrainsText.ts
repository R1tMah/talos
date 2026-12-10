/** What the card says when no train is scheduled after the time. */
export function noTrainsText(tomorrow: boolean): string {
  return tomorrow ? "No more trains scheduled after that time tomorrow." : "No more trains scheduled today.";
}
