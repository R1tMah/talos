import { moneyTyped } from "./food";

// A number written as one, whole: not part of "$12", "1.2k", "12/3", "3:30", "-5" or "1,250".
const NUMBER_AT = (n: string) => new RegExp(`(?<![\\p{L}\\p{N}_$.,/:−‒-―+-])${n}(?![\\p{L}\\p{N}_$/:]|[.,]\\d)`, "u");
// The same number with a money word or sign: "12 dollars", "12 bucks", "12 usd", "12$", "usd 12".
const MONEY_AFTER = (n: string) => new RegExp(`(?<![\\p{L}\\p{N}_$.,/:−‒-―+-])${n}\\s*(?:\\$|(?:dollars?|bucks?|usd)(?![\\p{L}\\p{N}_]))`, "iu");
const MONEY_BEFORE = (n: string) => new RegExp(`(?<![\\p{L}\\p{N}_])usd\\s*${n}(?![\\p{L}\\p{N}_$/:]|[.,]\\d)`, "iu");

/**
 * How the owner wrote `n` as an amount of money in `text`:
 * - "money": with a $ or a money word ("$12", "12 bucks", "12 dollars", "12$", "USD 12");
 * - "bare": only as a plain number ("spent 12 on lunch"), so the tool asks before using it;
 * - null: not at all, so it can't be the amount.
 * A number that's part of something else (the "1.2" of "$1.2k", "12/3", "600cal") is neither.
 */
export function amountIn(n: number, text: string): "money" | "bare" | null {
  if (!Number.isFinite(n) || n <= 0) return null;
  if (moneyTyped(n, text)) return "money";
  // Every way the number can be written: 12, 12.0, 12.00, 1,200, 1200.5, 1,200.50.
  const forms = writtenForms(n);
  if (forms.some((f) => MONEY_AFTER(f).test(text) || MONEY_BEFORE(f).test(text))) return "money";
  if (forms.some((f) => NUMBER_AT(f).test(text))) return "bare";
  return null;
}

function writtenForms(n: number): string[] {
  const whole = Math.trunc(n);
  const cents = Math.round((n - whole) * 100);
  const grouped = whole.toLocaleString("en-US");
  const ints = grouped === String(whole) ? [String(whole)] : [String(whole), grouped];
  const tails = cents === 0 ? ["", "\\.0", "\\.00"] : cents % 10 === 0 ? [`\\.${cents / 10}`, `\\.${cents}`] : [`\\.${String(cents).padStart(2, "0")}`];
  return ints.flatMap((i) => tails.map((t) => i + t));
}
