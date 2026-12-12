/** What's missing in a Calendar source's settings, or null when it can be saved. */
export function calendarProblem(title: string, calendars: unknown[]): string | null {
  if (!title.trim()) return "Name is required.";
  if (!calendars.length) return "Pick at least one calendar.";
  return null;
}
