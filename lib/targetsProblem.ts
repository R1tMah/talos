const isInt = (v: number, min: number, max: number) => Number.isInteger(v) && v >= min && v <= max;

/** What's wrong with daily targets, in Settings' words, or null when they can be saved. */
export function targetsProblem(calories: number, protein: number): string | null {
  if (!isInt(calories, 500, 10000)) return "Calories must be a whole number from 500 to 10,000.";
  if (!isInt(protein, 0, 500)) return "Protein must be a whole number from 0 to 500.";
  return null;
}
