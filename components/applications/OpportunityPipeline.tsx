"use client";

import Link from "next/link";
import { AttachmentCount } from "@/components/resume/JobAttachments";
import { fmtDay } from "@/lib/date";
import type { AttachmentCounts } from "@/lib/jobAttachmentsData";
import { opportunityHref } from "@/lib/opportunity/opportunityHref";
import type { ListRow } from "@/lib/ownerLists";
import { attachmentsOf } from "@/lib/recruiting/attachmentsOf";
import { groupOf } from "@/lib/recruiting/groupOf";
import { OPPORTUNITY_GROUPS } from "@/lib/recruiting/OPPORTUNITY_GROUPS";
import type { OpportunityGroup } from "@/lib/recruiting/OpportunityGroup";
import type { OpportunityRow } from "@/lib/recruiting/OpportunityRow";
import { OpportunityStatus } from "./OpportunityStatus";
import css from "./Opportunities.module.css";

/**
 * The same rows as the list, a column per group (stacked on a phone). No dragging: a status
 * changes through its pill, which keyboards reach too.
 */
export function OpportunityPipeline({ rows, shown, counts, statuses, attachments, onApply, onRestatus }: {
  rows: OpportunityRow[];
  /** The groups the view covers, each a column even when empty. */
  shown: OpportunityGroup[];
  counts: Record<OpportunityGroup, number>;
  statuses: readonly ListRow[];
  attachments: AttachmentCounts | null;
  onApply: (o: OpportunityRow) => void;
  onRestatus: (o: OpportunityRow) => void;
}) {
  return (
    <div className={css.pipeline}>
      {OPPORTUNITY_GROUPS.filter((g) => shown.includes(g.key)).map((g) => {
        const mine = rows.filter((o) => groupOf(o.stage) === g.key);
        return (
          <section key={g.key} className={css.column} aria-label={`${g.label}, ${counts[g.key]}`}>
            <div className={css.columnHead}>
              <span className="label">{g.label}</span>
              <span className="faint num">{counts[g.key]}</span>
            </div>
            {mine.length === 0 && <p className={css.note}>None.</p>}
            {mine.map((o) => (
              <div key={o.id} className={`card ${css.card}`}>
                <Link href={opportunityHref(o)} className={css.cardTitle}>
                  <span style={{ display: "flex", alignItems: "center", minWidth: 0 }}>
                    <span className="cell-main">{o.organization}</span>
                    <AttachmentCount n={attachmentsOf(o, attachments)} />
                  </span>
                  <span className="cell-sub">{o.role}</span>
                </Link>
                <div className={css.cardFoot}>
                  <span className="faint num">{o.appliedOn ? `Applied ${fmtDay(o.appliedOn)}` : `Saved ${fmtDay(o.capturedOn)}`}</span>
                  <OpportunityStatus o={o} statuses={statuses} onApply={onApply} onRestatus={onRestatus} />
                </div>
              </div>
            ))}
          </section>
        );
      })}
    </div>
  );
}
