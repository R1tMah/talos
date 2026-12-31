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
      unit: "applied",
      rows: {
        total: { label: "Applied, all time", value: 3 },
        appliedWeek: { label: "Applied this wk", value: 2 },
        statuses: [
          { label: "Applied", of: "Applied", value: 2 },
          { label: "Interview", of: "Interview", value: 1 },
        ],
        applied30: { label: "Applied, last 30 days", value: 3 },
        active: { label: "Active opportunities", value: 4 },
        stages: [
          { label: "Active, saved", of: "saved", value: 1 },
          { label: "Active, applied", of: "applied", value: 2 },
          { label: "Active, interview", of: "interview", value: 1 },
        ],
        offers: { label: "Offers now", value: 0 },
      },
    },
    callbacks: {
      value: 1,
      unit: "interview held",
      rows: {
        interviews: { label: "Interviews, all time", value: 1 },
        interviewsMonth: { label: "Interviews held this month", value: 1 },
        oas: { label: "Assessments taken, all time", value: 2 },
        recruiter: { label: "Recruiter screens, all time", value: 1 },
        assessmentsMonth: { label: "Assessments this month", value: 1 },
        canceledMonth: { label: "Canceled this month", value: 0 },
      },
    },
    prep: {
      value: 4,
      unit: "entries this wk",
      rows: {
        week: { label: "Prep entries this wk", value: 4 },
        minutesWeek: { label: "Prep time this wk", value: "3 h 15 min" },
        month: { label: "Prep entries this month", value: 9 },
        "leetcode.week": { label: "LeetCode this wk", value: 8, unit: "problems" },
        "leetcode.days": { label: "LeetCode days this wk", value: 4 },
        "leetcode.redo": { label: "LeetCode redo queue", value: 3 },
        "sysdesign.mocks": { label: "System design mocks", value: 2 },
        "sysdesign.last": { label: "Last system design mock", value: ago(5) },
        "sysdesign.week": { label: "System design mocks this wk", value: 1 },
        "aiassisted.mocks": { label: "AI-assisted mocks", value: 1 },
        "aiassisted.last": { label: "Last AI-assisted mock", value: ago(9) },
        "aiassisted.week": { label: "AI-assisted mocks this wk", value: 0 },
        "behavioral.score": { label: "Last behavioral score", value: 7.5, unit: "/10" },
        "behavioral.mocks": { label: "Behavioral mocks", value: 4 },
        "behavioral.last": { label: "Last behavioral mock", value: ago(3) },
        "mocks.week": { label: "Mocks this wk", value: 2 },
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
    github: {
      value: 14,
      unit: "commits this wk",
      rows: {
        week: { label: "This wk", value: 14, unit: "commits" },
        today: { label: "Today", value: 3 },
        month: { label: "This month", value: 41 },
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
