"use client";

import { useState } from "react";
import { fmtDay, fmtDow, fmtNum } from "@/lib/date";
import { grams } from "@/lib/nutrition/grams";
import { historyGroups, type HistoryBy } from "@/lib/nutrition/historyGroups";
import { loggedDaysText } from "@/lib/nutrition/loggedDaysText";
import type { DayTotal } from "@/lib/nutritionData";
import s from "./TrendsView.module.css";

/** Every logged day, by week or by month, a few groups at a time. Each group says its totals over its logged days only. */
export function TrendsHistory({
  days, today, date, targetsShown, onPickDay,
}: {
  days: DayTotal[];
  today: string;
  date: string;
  targetsShown: boolean;
  onPickDay: (date: string) => void;
}) {
  const [by, setBy] = useState<HistoryBy>("week");
  const [shown, setShown] = useState(6);
  const groups = historyGroups(days, by, today);

  return (
    <section aria-labelledby="trends-history-label" className={s.history}>
      <div className={s.historyHead}>
        <h2 id="trends-history-label">History</h2>
        <div className={`seg ${s.by}`} role="group" aria-label="Group history by">
          {(["week", "month"] as const).map((b) => (
            <button key={b} type="button" aria-pressed={by === b} onClick={() => setBy(b)}>
              By {b}
            </button>
          ))}
        </div>
      </div>
      {groups.length === 0 ? (
        <div className="card">
          <div className="empty"><span>Nothing logged yet.</span></div>
        </div>
      ) : (
        <>
          {groups.slice(0, shown).map((g) => (
            <div key={g.summary.start} className={`card ${s.group}`}>
              <h3 className={s.groupHead}>
                <span>{g.label}</span>
                <span className={`num ${s.groupLine}`}>
                  {fmtNum(g.summary.cal)} kcal{g.summary.avgCal != null && <> · avg {fmtNum(g.summary.avgCal)} kcal of {loggedDaysText(g.summary.logged)}</>}
                </span>
                <span className={`num ${s.groupLine} ${s.faint}`}>
                  avg {grams(g.summary.avgProtein)} g protein · {g.summary.logged} of {g.summary.length} days logged{g.summary.partial ? " so far" : ""}
                </span>
              </h3>
              <ul className={s.days}>
                {g.days.map((d) => {
                  const name = `${fmtDow(d.date)} ${fmtDay(d.date)}`;
                  return (
                    <li key={d.date}>
                      <button
                        type="button"
                        className={s.day}
                        aria-current={d.date === date ? "date" : undefined}
                        aria-label={`${name}: ${fmtNum(d.cal)} kcal${targetsShown ? ` of ${fmtNum(d.calTarget)} target` : ""}, ${grams(d.p)} g protein. Open in Food log`}
                        onClick={() => onPickDay(d.date)}
                      >
                        <span className={s.dayName}>{name}</span>
                        <span className={s.dayValues}>
                          <span className="num">
                            {fmtNum(d.cal)} kcal{targetsShown && <span className={s.faint}> / {fmtNum(d.calTarget)}</span>}
                          </span>
                          <span className={`num ${s.faint}`}>{grams(d.p)} g protein</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
          {groups.length > shown && (
            <button type="button" className="btn btn-block" onClick={() => setShown((n) => n + 6)}>
              Show earlier {by === "week" ? "weeks" : "months"} ({groups.length - shown} more)
            </button>
          )}
        </>
      )}
    </section>
  );
}
