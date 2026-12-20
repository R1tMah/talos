import { fmtNum } from "@/lib/date";

/** A day's calories as Trends shows them: "Not logged" with no entries, never "0 kcal", which is a logged zero. */
export const dayCalText = (total: { cal: number } | null) => (total ? `${fmtNum(total.cal)} kcal` : "Not logged");
