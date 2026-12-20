"use client";

import { IconChevron } from "@/components/Icons";
import { addDays, fmtDay, fmtDow, fmtNum } from "@/lib/date";
import { dayCalText } from "@/lib/nutrition/dayCalText";
import { grams } from "@/lib/nutrition/grams";
import { loggedDaysText } from "@/lib/nutrition/loggedDaysText";
import { weekDays } from "@/lib/nutrition/weekDays";
import { weekLabel } from "@/lib/nutrition/weekLabel";
import { weekNav } from "@/lib/nutrition/weekNav";
import { weekSummary } from "@/lib/nutrition/weekSummary";
import type { DayTotal } from "@/lib/nutritionData";
import s from "./TrendsView.module.css";

/** One week: its totals over logged days only, then Monday to Sunday, with arrows to the weeks either side. */
export function TrendsWeek({
  days, start, today, date, targetsShown, onWeek, onPickDay,
}: {
  days: DayTotal[];
  start: string;
  today: string;
  date: string;
  targetsShown: boolean;
  onWeek: (start: string) => void;
  onPickDay: (date: string) => void;
}) {
  const week = weekSummary(days, start, today);
  const label = weekLabel(week);
  // days is newest first, so its last row is the first day ever logged.
  const { prev, next } = weekNav(start, today, days.length ? days[days.length - 1].date : null);
  const list = weekDays(days, start, today);
  const most = Math.max(0, ...list.map((d) => d.total?.cal ?? 0));

  return (
    <section className={`card ${s.week}`} aria-labelledby="trends-week-label">
      <div className={s.nav}>
        <button type="button" className={`btn ${s.arrow}`} disabled={!prev} onClick={() => prev && onWeek(prev)} aria-label={prev ? `Previous week, week of ${fmtDay(prev)}` : "Previous week"}>
          <IconChevron size={18} className={s.back} />
        </button>
        <div className={s.title}>
          <h2 id="trends-week-label" aria-live="polite">{label}</h2>
          <span className={s.range}>{fmtDay(week.start)} – {fmtDay(addDays(week.start, 6))}</span>
        </div>
        <button type="button" className={`btn ${s.arrow}`} disabled={!next} onClick={() => next && onWeek(next)} aria-label={next ? `Next week, week of ${fmtDay(next)}` : "Next week"}>
          <IconChevron size={18} />
        </button>
      </div>

      <dl className={s.stats}>
        <div>
          <dt>{week.current ? "Calories so far" : "Calories"}</dt>
          <dd className="num">{fmtNum(week.cal)} <small>kcal</small></dd>
          <dd className={s.sub}>{week.current ? "Week to date" : "Full week"}</dd>
        </div>
        <div>
          <dt>Daily average</dt>
          <dd className="num">{week.avgCal == null ? "–" : <>{fmtNum(week.avgCal)} <small>kcal</small></>}</dd>
          <dd className={s.sub}>{week.logged ? `avg of ${loggedDaysText(week.logged)}` : "No days logged"}</dd>
        </div>
        <div>
          <dt>Days logged</dt>
          <dd className="num">{week.logged} <small>of {week.length}</small></dd>
          <dd className={s.sub}>{week.current ? "so far this week" : "in the week"}</dd>
        </div>
        <div>
          <dt>Average protein</dt>
          <dd className="num">{week.avgProtein == null ? "–" : <>{grams(week.avgProtein)} <small>g</small></>}</dd>
          <dd className={s.sub}>{week.logged ? "per logged day" : "No days logged"}</dd>
        </div>
      </dl>

      <ul className={s.days} aria-label={`${label}, day by day`}>
        {list.map(({ date: d, total, future }) => {
          const name = `${fmtDow(d)} ${fmtDay(d)}`;
          const value = future ? "Not yet" : dayCalText(total);
          const target = targetsShown && total ? ` of ${fmtNum(total.calTarget)} target` : "";
          const body = (
            <>
              <span className={s.dayName}>{name}</span>
              <span className={s.dayValues}>
                <span className={`num ${total ? "" : s.faint}`}>
                  {value}
                  {targetsShown && total && <span className={s.faint}> / {fmtNum(total.calTarget)}</span>}
                </span>
                {total && <span className={`num ${s.faint}`}>{grams(total.p)} g protein</span>}
              </span>
              {total && most > 0 && <span className={s.bar} aria-hidden style={{ width: `${(total.cal / most) * 100}%` }} />}
            </>
          );
          return (
            <li key={d}>
              {future ? (
                <div className={`${s.day} ${s.later}`}>{body}</div>
              ) : (
                <button
                  type="button"
                  className={s.day}
                  aria-current={d === date ? "date" : undefined}
                  aria-label={`${name}: ${value}${target}${total ? `, ${grams(total.p)} g protein` : ""}. Open in Food log`}
                  onClick={() => onPickDay(d)}
                >
                  {body}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

