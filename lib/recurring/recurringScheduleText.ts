import type { RecurringSchedule } from "./RecurringSchedule";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function ordinal(n: number) {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return `${n}${teen ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th"}`;
}

/** "Every Tuesday", "Mon, Wed, Fri", "Every month on the 1st", "Every year on Mar 3". Weeks read Monday first. */
export function recurringScheduleText(s: RecurringSchedule): string {
  switch (s.repeats) {
    case "daily":
      return "Every day";
    case "weekly": {
      const days = [...new Set(s.weekdays)].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
      if (days.length === 7) return "Every day";
      if (days.length === 1) return `Every ${DAYS[days[0]]}`;
      if (days.join() === "1,2,3,4,5") return "Weekdays";
      if (days.join() === "6,0") return "Weekends";
      return days.map((d) => DAYS[d].slice(0, 3)).join(", ");
    }
    case "monthly":
      return s.monthDay >= 31 ? "Every month on the last day" : `Every month on the ${ordinal(s.monthDay)}`;
    case "yearly":
      return `Every year on ${MONTHS[s.month - 1]} ${s.monthDay}`;
  }
}
