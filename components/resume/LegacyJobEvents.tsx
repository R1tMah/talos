"use client";

import Link from "next/link";
import { LoadFailed } from "@/components/LoadFailed";
import { fmtFullDay } from "@/lib/date";
import { useJobEvents } from "@/lib/recruiting/useJobEvents";
import s from "./resume.module.css";

const SHOWN = 5;

/** The callbacks tied to an application, as the job page listed them before events existed. Hidden when there are none. */
export function LegacyJobEvents({ applicationId, addDebrief }: { applicationId: string; addDebrief?: string }) {
  const { data, state, reload } = useJobEvents(applicationId);
  if (state === "loading" || (state === "ready" && !data?.length)) return null;
  return (
    <section className={`card pad ${s.section}`} aria-label="Events">
      <div className={s.head}>
        <span className="label">Events</span>
        <span style={{ display: "flex", gap: "var(--s-2)" }}>
          {data && data.length > SHOWN && (
            <Link className="btn btn-ghost btn-sm" href="/tabs/callbacks">
              All {data.length}
            </Link>
          )}
          {addDebrief && (
            <Link className="btn btn-sm" href={addDebrief}>
              Add debrief
            </Link>
          )}
        </span>
      </div>
      {state === "failed" || !data ? (
        <LoadFailed message="Couldn’t load the events." onRetry={reload} />
      ) : (
        <ul className={s.list}>
          {data.slice(0, SHOWN).map((r) => (
            <li key={r.id}>
              <Link className={s.eventRow} href={`/tabs/callbacks/${r.id}`}>
                <span className="cell-main">{r.kind}</span>
                <span className="cell-sub">{[r.date ? fmtFullDay(r.date) : "No date", r.outcome].filter(Boolean).join(" · ")}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
