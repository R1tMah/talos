/** True when `n` is literally one of the numbers the owner typed. */
export function typed(n: unknown, text: string): n is number {
  if (typeof n !== "number" || !Number.isFinite(n)) return false;
  return (text.match(/\d+(?:\.\d+)?/g) ?? []).some((t) => Number(t) === n);
}
