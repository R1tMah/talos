import { fmtDay, fmtFullDay } from "@/lib/date";

/** The ended tag: "Ended Dec 20", with the year when it isn't this year's ("Ended Dec 20, 2025"). */
export const endedLabel = (endsOn: string, today: string): string =>
  `Ended ${endsOn.slice(0, 4) === today.slice(0, 4) ? fmtDay(endsOn) : fmtFullDay(endsOn)}`;
