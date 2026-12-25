import { addDays, fmtDay } from "../date";
import type { CardExample } from "./CardExample";
import type { ExampleCard } from "./ExampleCard";

/**
 * Made-up numbers for every Home card, shown in onboarding's dashboard on a card with no data of
 * the user's own, so a new user sees what each card will say. Labels follow the real rows'
 * (lib/useCardRows.ts) so a stat picked here reads as it will on Home. `today` dates the
 * "last" rows a few days back, so nothing looks stale or in the future.
 */
export function cardExamples(today: string): { [C in ExampleCard]: CardExample<C> } {
  const ago = (days: number) => fmtDay(addDays(today, -days));
  const journal = (n: number, week: number, last: number): CardExample<"personal"> => ({
    value: n,
    unit: "entries",
    rows: {
      count: { label: "Entries", value: n },
      week: { label: "This wk", value: week },
      last: { label: "Last entry", value: ago(last) },
    },
  });
  return {
    weight: {
      value: 172.4,
      unit: "lb",
      rows: {
        latest: { label: "Latest", value: "172.4", unit: "lb" },
        thisWeek: { label: "This wk, 4d", value: "172.9" },
        lastWeek: { label: "Last wk", value: "173.6" },
      },
    },
    lifts: {
      value: 3,
      unit: "this wk",
      rows: {
        week: { label: "This wk", value: 3, unit: "workouts" },
        last: { label: "Last", value: ago(1) },
      },
    },
    nutrition: {
      value: "1,850",
      unit: "kcal",
      rows: {
        calories: { label: "Today", value: "1,850", unit: "kcal" },
        protein: { label: "Protein", value: "120 / 150 g" },
        target: { label: "Target", value: "2,200" },
      },
    },
    meals: { value: 6, unit: "meals", rows: { count: { label: "Saved meals", value: 6 } } },
    foods: { value: 24, unit: "foods", rows: { count: { label: "Foods", value: 24 } } },
    runs: {
      value: 9.3,
      unit: "mi this wk",
      rows: {
        miles: { label: "This wk", value: 9.3, unit: "mi" },
        count: { label: "Runs this wk", value: 3 },
        last: { label: "Last", value: `3.1 mi, ${ago(2)}` },
      },
    },
    applications: {
      value: 3,
      unit: "applications sent",
      rows: {
        total: { label: "Sent, all time", value: 3, unit: "applications" },
        appliedWeek: { label: "Applied this wk", value: 2 },
        statuses: [
          { label: "Applied", value: 2 },
          { label: "Interview", value: 1 },
        ],
        applied30: { label: "Applied, last 30 days", value: 3 },
        active: { label: "Active opportunities", value: 4 },
        stages: [
          { label: "Active, saved", value: 1 },
          { label: "Active, applied", value: 2 },
          { label: "Active, interview", value: 1 },
        ],
        offers: { label: "Offers now", value: 0 },
      },
    },
    callbacks: {
      value: 1,
      unit: "interview held",
      rows: {
        interviews: { label: "Held, all time", value: 1, unit: "interview" },
        interviewsMonth: { label: "Held this month", value: 1, unit: "interview" },
        oas: { label: "Taken, all time", value: 2, unit: "assessments" },
        recruiter: { label: "Held, all time", value: 1, unit: "recruiter screen" },
        assessmentsMonth: { label: "Taken this month", value: 1, unit: "assessment" },
        canceledMonth: { label: "Canceled this month", value: 0, unit: "events" },
      },
    },
    prep: {
      value: 4,
      unit: "entries this wk",
      rows: {
        week: { label: "Logged this wk", value: 4, unit: "prep entries" },
        minutesWeek: { label: "Prep time this wk", value: "3 h 15 min" },
        month: { label: "Logged this month", value: 9, unit: "prep entries" },
      },
    },
    leetcode: {
      value: 8,
      unit: "this wk",
      rows: {
        week: { label: "This wk", value: 8, unit: "problems" },
        days: { label: "Days this wk", value: 4 },
        redo: { label: "Redo queue", value: 3 },
      },
    },
    sysdesign: {
      value: 2,
      unit: "mocks",
      rows: { mocks: { label: "Mocks", value: 2 }, last: { label: "Last", value: ago(5) } },
    },
    aiassisted: {
      value: 1,
      unit: "mock",
      rows: { mocks: { label: "Mocks", value: 1 }, last: { label: "Last", value: ago(9) } },
    },
    behavioral: {
      value: 7.5,
      unit: "/10 last",
      rows: {
        score: { label: "Last score", value: 7.5, unit: "/10" },
        mocks: { label: "Mocks", value: 4 },
        last: { label: "Last", value: ago(3) },
      },
    },
    personal: journal(12, 3, 1),
    learning: {
      value: 2,
      unit: "lessons today",
      rows: {
        today: { label: "Today", value: 2, unit: "lessons" },
        next: { label: "Next", value: "Binary search" },
        active: { label: "Active", value: 1 },
      },
    },
    experiences: {
      value: 5,
      unit: "to try",
      rows: {
        pending: { label: "To try", value: 5 },
        latest: { label: "Latest", value: "Sunrise hike" },
        done: { label: "Done", value: 8 },
      },
    },
    "experiences-done": {
      value: 8,
      unit: "done",
      rows: { done: { label: "Done", value: 8 }, latest: { label: "Latest", value: "Sunrise hike" } },
    },
    chess: {
      value: "2-1",
      unit: "today",
      rows: {
        today: { label: "Today", value: "2-1" },
        rapid: { label: "Rapid", value: 1240 },
        blitz: { label: "Blitz", value: 1105 },
        rapidChange: { label: "Rapid today", value: "+12" },
      },
    },
    reminders: {
      value: 4,
      unit: "reminders",
      rows: { count: { label: "Reminders", value: 4 }, next: { label: "Next shows", value: ago(-6) } },
    },
    letters: {
      value: 2,
      unit: "sealed",
      rows: { sealed: { label: "Sealed", value: 2 }, next: { label: "Next unlocks", value: ago(-40) } },
    },
    "letters-opened": {
      value: 1,
      unit: "opened",
      rows: { opened: { label: "Opened", value: 1 }, last: { label: "Last opened", value: ago(20) } },
    },
  };
}
