"use client";

import Link from "next/link";
import { IconChevron } from "@/components/Icons";
import { SectionTitle } from "@/components/ui";
import type { UpcomingItem } from "@/lib/recruiting/overview/UpcomingItem";
import { upcomingWhen } from "@/lib/recruiting/overview/upcomingWhen";
import s from "./overview.module.css";

const KIND: Record<UpcomingItem["kind"], string | null> = { event: null, next_action: "Next action", follow_up: "Follow-up" };

/** Events ahead and reminders due over the next two weeks, soonest first, each opening its record. */
export function OverviewUpcoming({ items, zone, today }: { items: readonly UpcomingItem[]; zone: string | null; today: string }) {
  return (
    <section className={s.section} aria-label="Upcoming">
      <SectionTitle>Upcoming</SectionTitle>
      {items.length === 0 ? (
        <p className={s.note}>Nothing scheduled or due in the next two weeks.</p>
      ) : (
        <div className={`card ${s.list}`}>
          {items.map((item) => (
            <Link key={item.key} href={item.href} className={s.row}>
              <span className={s.text}>
                <span className={s.top}>
                  <span className={s.title}>{item.title}</span>
                  <span className={s.when}>{upcomingWhen(item, zone, today)}</span>
                </span>
                <span className={s.sub}>
                  {KIND[item.kind] && <span className={s.kind}>{KIND[item.kind]}: </span>}
                  {item.detail}
                </span>
              </span>
              <IconChevron size={16} className={s.chev} />
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
