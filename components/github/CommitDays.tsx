"use client";

import { useState, type KeyboardEvent } from "react";
import { fmtDay, fmtDow, fmtNum } from "@/lib/date";
import styles from "./github.module.css";

const said = (n: number) => `${fmtNum(n)} ${n === 1 ? "commit" : "commits"}`;

/** One bar per day. Hover, tap or the arrow keys pick a day, whose count is read out above the bars. */
export function CommitDays({ days }: { days: { day: string; commits: number }[] }) {
  const [picked, setPicked] = useState<string | null>(null);
  const max = Math.max(...days.map((d) => d.commits));
  const at = days.findIndex((d) => d.day === picked);
  const shown = days[at];

  const onKeyDown = (e: KeyboardEvent) => {
    const from = at < 0 ? days.length : at;
    const to = { ArrowLeft: from - 1, ArrowRight: from + 1, Home: 0, End: days.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    setPicked(days[Math.min(Math.max(to, 0), days.length - 1)].day);
  };

  return (
    <section className={`card ${styles.days}`}>
      <span className={`num ${styles.readout}`} aria-live="polite">
        {shown ? `${fmtDow(shown.day)}, ${fmtDay(shown.day)}: ${said(shown.commits)}` : said(days.reduce((n, d) => n + d.commits, 0))}
      </span>
      <div
        className={styles.plot}
        role="group"
        aria-label="Commits per day. Use the arrow keys to read each day."
        tabIndex={0}
        onKeyDown={onKeyDown}
        onPointerLeave={(e) => e.pointerType === "mouse" && setPicked(null)}
      >
        {days.map((d) => (
          <span
            key={d.day}
            aria-hidden
            className={styles.day}
            data-picked={d.day === picked || undefined}
            onPointerEnter={() => setPicked(d.day)}
            onClick={() => setPicked(d.day)}
          >
            {d.commits > 0 && <span className={styles.bar} style={{ height: `${(d.commits / max) * 100}%` }} />}
          </span>
        ))}
      </div>
      <div className={`num ${styles.axis}`} aria-hidden>
        <span>{fmtDay(days[0].day)}</span>
        <span>{fmtDay(days[days.length - 1].day)}</span>
      </div>
    </section>
  );
}
