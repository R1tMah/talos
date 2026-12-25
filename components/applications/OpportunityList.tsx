"use client";

import { useRouter } from "next/navigation";
import { DataTable, type DividerRow } from "@/components/DataTable";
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

/**
 * The fast table: one row per opportunity, under a heading per group when more than one shows
 * (a heading narrows the list to its group, given `onGroup`). Swipe left to remove, confirmed first.
 */
export function OpportunityList({ rows, counts, statuses, attachments, onGroup, onApply, onRestatus, onRemove }: {
  rows: OpportunityRow[];
  counts: Record<OpportunityGroup, number>;
  statuses: readonly ListRow[];
  attachments: AttachmentCounts | null;
  onGroup?: (g: OpportunityGroup) => void;
  onApply: (o: OpportunityRow) => void;
  onRestatus: (o: OpportunityRow) => void;
  onRemove: (o: OpportunityRow) => void;
}) {
  const router = useRouter();
  const groups = new Set(rows.map((o) => groupOf(o.stage)));
  const withHeads: (OpportunityRow | DividerRow)[] = groups.size < 2 ? rows : rows.flatMap((o, i) => {
    const g = groupOf(o.stage);
    if (i > 0 && groupOf(rows[i - 1].stage) === g) return [o];
    const label = OPPORTUNITY_GROUPS.find((x) => x.key === g)!.label;
    return [{ id: `group-${g}`, divider: true as const, content: `${label} · ${counts[g]}`, ...(onGroup && { label: `Show only ${label}`, onClick: () => onGroup(g) }) }, o];
  });
  return (
    <DataTable
      rows={withHeads}
      onRowClick={(o) => router.push(opportunityHref(o))}
      onDelete={onRemove}
      columns={[
        {
          key: "date", label: "Date", width: "46px",
          render: (o) => <span className="faint" title={o.appliedOn ? "Applied" : "Saved"}>{fmtDay(o.appliedOn ?? o.capturedOn)}</span>,
        },
        {
          key: "company", label: "Organization", width: "1fr",
          render: (o) => (
            <>
              <div style={{ display: "flex", alignItems: "center", minWidth: 0 }}>
                <div className="cell-main">{o.organization}</div>
                <AttachmentCount n={attachmentsOf(o, attachments)} />
              </div>
              <div className="cell-sub">{o.role}</div>
            </>
          ),
        },
        {
          key: "status", label: "Status", width: "auto", align: "right",
          render: (o) => <OpportunityStatus o={o} statuses={statuses} onApply={onApply} onRestatus={onRestatus} />,
        },
      ]}
    />
  );
}
