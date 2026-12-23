"use client";

import { fmtFullDay, toISO } from "@/lib/date";
import type { HistoryEntry } from "@/lib/recruiting/statusHistory";
import s from "./resume.module.css";

const line = (e: HistoryEntry) =>
  e.kind === "saved" ? { date: e.date, text: "Saved" }
  // The status it was logged as, when that says more than "Applied".
  : e.kind === "applied" ? { date: e.date, text: e.status && e.status.toLowerCase() !== "applied" ? `Applied · ${e.status}` : "Applied" }
  : { date: toISO(new Date(e.at)), text: `${e.from} → ${e.to}` };

/** Every status change, oldest first, with its date. Read-only: it's what the actions log recorded. */
export function StatusHistorySection({ history }: { history: HistoryEntry[] }) {
  if (!history.length) return null;
  return (
    <section className={`card pad ${s.section}`} aria-label="Status history">
      <span className="label">Status history</span>
      <ol className={s.list}>
        {history.map((e, i) => {
          const { date, text } = line(e);
          return (
            <li key={i} className={s.historyRow}>
              <span className={s.historyDate}>{fmtFullDay(date)}</span>
              <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>{text}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
