import Link from "next/link";
import { EmptyState, Tag } from "@/components/ui";
import { betaDayLabel } from "@/lib/betaDayLabel";
import type { BetaFeedItem } from "@/lib/betaFeed";
import type { BetaDay } from "@/lib/betaGroupByDay";
import styles from "./BetaCandidates.module.css";

/** Beta candidates' Feedback view: everyone's feedback under day headings, newest first. */
export function BetaFeedbackFeed({ days, today }: { days: BetaDay<BetaFeedItem>[]; today: string }) {
  if (!days.length) return <div className="card"><EmptyState text="No feedback yet." /></div>;
  return days.map((day) => (
    <section key={day.date} style={{ display: "contents" }}>
      <span className={`label ${styles.dayHead}`}>{betaDayLabel(day.date, today, day.approx)}</span>
      <div className="card list">
        {day.items.map((x) => (
          <div key={x.key} className={styles.item}>
            <span className={styles.itemHead}>
              <Link href={`/settings/beta-candidates/${x.candidate.id}`} className={styles.who}>{x.candidate.name}</Link>
              {x.inApp && <Tag tone="tag-outline">In app</Tag>}
              {x.approx && !day.approx && <span>date approximate</span>}
            </span>
            <span className={styles.body}>{x.body}</span>
          </div>
        ))}
      </div>
    </section>
  ));
}
