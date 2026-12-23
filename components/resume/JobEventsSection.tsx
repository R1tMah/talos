"use client";

import Link from "next/link";
import { LoadFailed } from "@/components/LoadFailed";
import { fmtFullDay } from "@/lib/date";
import { useJobEvents } from "@/lib/recruiting/useJobEvents";
import s from "./resume.module.css";

const SHOWN = 5;

/**
 * Callbacks linked to this application (calls, assessments, interviews), each opening its own
 * page. Read-only: they're added and edited on Callbacks. Hidden when there are none.
 */
export function JobEventsSection({ applicationId }: { applicationId: string }) {
  const { data, state, reload } = useJobEvents(applicationId);
  if (state === "loading" || (state === "ready" && !data?.length)) return null;
  return (
    <section className={`card pad ${s.section}`} aria-label="Events">
      <div className={s.head}>
        <span className="label">Events</span>
        {data && data.length > SHOWN && (
          <Link className="btn btn-ghost btn-sm" href="/tabs/callbacks">
            All {data.length}
          </Link>
        )}
      </div>
      {state === "failed" || !data ? (
        <LoadFailed message="Couldn’t load the events." onRetry={reload} />
      ) : (
        <ul className={s.list}>
          {data.slice(0, SHOWN).map((e) => (
            <li key={e.id}>
              <Link className={s.eventRow} href={`/tabs/callbacks/${e.id}`}>
                <span className="cell-main">{e.kind}</span>
                <span className="cell-sub">
                  {[e.date ? fmtFullDay(e.date) : "No date", e.outcome].filter(Boolean).join(" · ")}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
