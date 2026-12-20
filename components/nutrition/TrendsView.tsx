"use client";

import { TrendsHistory } from "@/components/nutrition/TrendsHistory";
import { TrendsWeek } from "@/components/nutrition/TrendsWeek";
import type { DayTotal } from "@/lib/nutritionData";

/** Trends: one week at a time with its days, then every logged day by week or month. Picking a day opens it in Food log. */
export function TrendsView({
  days, date, today, week, onWeek, targetsShown, onPickDay,
}: {
  days: DayTotal[];
  date: string;
  today: string;
  /** The Monday of the week shown. */
  week: string;
  onWeek: (start: string) => void;
  /** Each logged day shows its stored calorie target beside its total (showTargets). */
  targetsShown: boolean;
  onPickDay: (date: string) => void;
}) {
  return (
    <>
      <TrendsWeek days={days} start={week} today={today} date={date} targetsShown={targetsShown} onWeek={onWeek} onPickDay={onPickDay} />
      <TrendsHistory days={days} today={today} date={date} targetsShown={targetsShown} onPickDay={onPickDay} />
    </>
  );
}
