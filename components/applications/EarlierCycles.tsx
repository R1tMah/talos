"use client";

import { Disclosure } from "@/components/Disclosure";
import { IconCalendar } from "@/components/Icons";
import type { AttachmentCounts } from "@/lib/jobAttachmentsData";
import type { ListRow } from "@/lib/ownerLists";
import type { RecruitingCycle } from "@/lib/recruiting/cycles/RecruitingCycle";
import type { OpportunityFilter } from "@/lib/recruiting/OpportunityFilter";
import type { OpportunityRow } from "@/lib/recruiting/OpportunityRow";
import { opportunityView } from "@/lib/recruiting/opportunityView";
import { OpportunityList } from "./OpportunityList";

/**
 * Applications from earlier recruiting cycles, one closed fold per cycle, newest first, below
 * this cycle's list. The search and filters narrow them as they narrow the list (every view, so
 * a closed one still shows); a fold with nothing left hides while they do.
 */
export function EarlierCycles({ groups, filter, statuses, attachments, onApply, onRestatus, onRemove }: {
  groups: readonly { cycle: RecruitingCycle; rows: OpportunityRow[] }[];
  filter: OpportunityFilter;
  statuses: readonly ListRow[];
  attachments: AttachmentCounts | null;
  onApply: (o: OpportunityRow) => void;
  onRestatus: (o: OpportunityRow) => void;
  onRemove: (o: OpportunityRow) => void;
}) {
  return groups.map(({ cycle, rows }) => {
    const view = opportunityView(rows, { ...filter, view: "all" });
    if (!view.rows.length) return null;
    const n = view.rows.length === rows.length ? `${rows.length}` : `${view.rows.length} of ${rows.length}`;
    return (
      <Disclosure key={cycle.start} icon={<IconCalendar size={18} />} title={cycle.name} label={`${cycle.name} applications`}
        summary={`${n} application${rows.length === 1 ? "" : "s"}`}>
        <OpportunityList rows={view.rows} counts={view.counts} statuses={statuses} attachments={attachments}
          onApply={onApply} onRestatus={onRestatus} onRemove={onRemove} />
      </Disclosure>
    );
  });
}
