"use client";

import Link from "next/link";
import { Disclosure } from "@/components/Disclosure";
import { IconCalendar } from "@/components/Icons";
import { LoadFailed } from "@/components/LoadFailed";
import { fmtDay, fmtFullDay } from "@/lib/date";
import { useJobEvents } from "@/lib/recruiting/useJobEvents";
import s from "./resume.module.css";

const SHOWN = 5;

/** The callbacks tied to an application, as the job page listed them before events existed. Hidden when there are none. */
export function LegacyJobEvents({ applicationId, addDebrief }: { applicationId: string; addDebrief?: string }) {
  const { data, state, reload } = useJobEvents(applicationId);
  if (state === "loading" || (state === "ready" && !data?.length)) return null;
  const latest = data?.[0];
  const summary = !latest ? "Couldn’t load" : [latest.kind, latest.date ? fmtDay(latest.date) : "No date", data.length > 1 && `${data.length} total`].filter(Boolean).join(" · ");
  return (
    <Disclosure icon={<IconCalendar size={18} />} title="Events" label="Events" summary={summary}>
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
      {(addDebrief || (data && data.length > SHOWN)) && (
        <div className={s.actions}>
          {addDebrief && (
            <Link className="btn btn-sm" href={addDebrief}>
              Add debrief
            </Link>
          )}
          {data && data.length > SHOWN && (
            <Link className="btn btn-ghost btn-sm" href="/tabs/callbacks">
              All {data.length}
            </Link>
          )}
        </div>
      )}
    </Disclosure>
  );
}
