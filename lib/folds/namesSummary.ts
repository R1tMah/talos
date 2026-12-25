// No "use client": pure, so it's unit tested.

/** "Coffee, Groceries +3": the first two names, then how many more. Empty with no names. */
export function namesSummary(names: readonly string[]) {
  const more = names.length - 2;
  return names.slice(0, 2).join(", ") + (more > 0 ? ` +${more}` : "");
}
