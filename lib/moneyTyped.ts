/**
 * A price is an amount the owner wrote with a dollar sign, taken whole
 * ("$16.50", "$1,250"; not "-$12", and not the "1.2" of "$1.2k"), so a calorie,
 * protein or minutes number can't pass as one.
 */
export function moneyTyped(n: number, text: string): boolean {
  // A leading sign (-, +, Unicode minus/dash) or trailing alphanumeric/decimal rules out non-prices.
  return [...text.matchAll(/([-+−‒-―]?)\s*\$\s?([\d,]*\d(?:\.\d+)?)(?![\p{L}\p{N}_]|[.,]\d)/gu)].some(([, sign, amt]) => {
    if (sign || !/^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/.test(amt)) return false;
    return Number(amt.replace(/,/g, "")) === n;
  });
}
