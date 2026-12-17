"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, useCallback, useState } from "react";
import { GroupIcon } from "@/components/GroupIcon";
import { GroupSheet } from "@/components/GroupSheet";
import { IconBack } from "@/components/Icons";
import { PageSkeleton } from "@/components/Skeleton";
import { EmptyState, Segmented } from "@/components/ui";
import { useArchivedTabs } from "@/lib/archivedTabs";
import { groupCardShown } from "@/lib/groupCardShown";
import { GROUPABLE_CARDS, groupableCard } from "@/lib/groupableCards";
import { useDashboardOrder } from "@/lib/useDashboardOrder";
import { useGroupActions } from "@/lib/useGroupActions";
import { useIsOwner } from "@/lib/useIsOwner";
import { useTrackerGroupList } from "@/lib/useTrackerGroupList";
import { GroupMember } from "./GroupMember";

/** A custom group's page: its members' own screens behind one switch, like Recruiting's. */
export function GroupPage({ id, initial }: { id: string; initial: string | null }) {
  const router = useRouter();
  const { groups, failed, reload } = useTrackerGroupList();
  const { order, replace } = useDashboardOrder();
  const { archived } = useArchivedTabs();
  const owner = useIsOwner();
  const [picked, setPicked] = useState(initial);
  const [editing, setEditing] = useState(false);
  const commitOrder = useCallback((next: string[]) => replace(next), [replace]);
  const actions = useGroupActions({ order, groups, reload, commitOrder });

  const group = groups?.find((g) => g.id === id);
  if (!group) {
    if (!groups && !failed) return <PageSkeleton />;
    return (
      <main className="screen">
        <Link href="/tabs" className="back" aria-label="Back to Home"><IconBack /></Link>
        <EmptyState text={failed ? "Couldn’t load this group." : "This group doesn’t exist any more."} />
      </main>
    );
  }

  // An archived tracker drops out of the switch until it's restored; it stays in the group.
  const shown = group.memberIds.filter((m) => groupCardShown(m, archived, owner));
  const current = picked && shown.includes(picked) ? picked : shown[0];
  const inOthers = new Set(groups!.filter((g) => g.id !== id).flatMap((g) => g.memberIds));
  const others = GROUPABLE_CARDS.map((c) => c.id as string).filter((c) => !inOthers.has(c) && !group.memberIds.includes(c) && groupCardShown(c, archived, owner));

  function pick(card: string) {
    setPicked(card);
    window.history.replaceState(null, "", `/tabs/group/${id}?tab=${card}`);
    window.scrollTo({ top: 0 });
  }

  return (
    <>
      <div className="group-strip">
        <div className="group-strip-head">
          <Link href="/tabs" className="back" aria-label="Back to Home"><IconBack /></Link>
          <span aria-hidden="true"><GroupIcon name={group.icon} /></span>
          <h1 className="group-strip-title">{group.name}</h1>
          <button type="button" className="btn btn-sm" onClick={() => setEditing(true)} disabled={!order}>Edit group</button>
        </div>
        {current && shown.length > 1 && (
          <Segmented scrollable value={current} onChange={pick}
            options={shown.map((m) => ({ value: m, label: groupableCard(m)?.title ?? m }))} />
        )}
      </div>
      {current ? (
        <Suspense fallback={<PageSkeleton />}>
          <GroupMember key={current} card={current} />
        </Suspense>
      ) : (
        <main className="screen"><EmptyState text="Every tracker in this group is archived. Restore one from Hidden trackers on Home." /></main>
      )}
      {editing && (
        <GroupSheet
          initial={{ group, members: group.memberIds }}
          available={[...group.memberIds, ...others]}
          onSave={(values) => actions.update(group, values)}
          onUngroup={async () => {
            if (!await actions.ungroup(group)) return false;
            router.replace("/tabs");
            return true;
          }}
          onClose={() => setEditing(false)}
        />
      )}
    </>
  );
}
