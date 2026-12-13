/**
 * The season_written event's value: how much was written, never what. The text is the user's
 * own and stays in their season.
 */
export function seasonWritten(opening: string, goals: string[]): { goals: number; opening_note: boolean; characters: number } {
  const kept = goals.map((g) => g.trim()).filter(Boolean);
  const note = opening.trim();
  return { goals: kept.length, opening_note: note !== "", characters: note.length + kept.reduce((sum, g) => sum + g.length, 0) };
}
