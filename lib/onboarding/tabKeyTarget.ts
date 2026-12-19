/**
 * The tab a key moves to in a tablist of `count` tabs, from `at`, per the ARIA tabs pattern: the
 * arrow keys wrap around, Home and End go to the ends. Null for any other key.
 */
export function tabKeyTarget(key: string, at: number, count: number): number | null {
  if (key === "ArrowRight") return (at + 1) % count;
  if (key === "ArrowLeft") return (at - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}
