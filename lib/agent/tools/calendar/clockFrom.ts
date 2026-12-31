/**
 * A clock time from the owner's words: "3pm", "3:30 pm", "15:00", "noon", "midnight".
 * A bare hour ("at 3") takes `meridiem` if given (from the other end of "3-4pm"), else null:
 * code doesn't guess between 3 AM and 3 PM.
 */
export function clockFrom(text: string | null, meridiem?: "am" | "pm" | null): string | null {
  const t = (text ?? "").trim().toLowerCase();
  if (!t) return null;
  if (/\bnoon\b/.test(t)) return "12:00";
  if (/\bmidnight\b/.test(t)) return "00:00";
  const m = t.match(/\b(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?|a|p)?\b/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  const mer = m[3] ? (m[3].startsWith("a") ? "am" : "pm") : meridiem ?? null;
  if (min > 59) return null;
  if (mer) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (mer === "pm" ? 12 : 0);
  } else if (!(h === 0 || (h >= 13 && h <= 23))) {
    return null; // "3" or "9:30" with no am/pm: ask rather than guess. "15:00" and "0:30" are clear.
  }
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}
