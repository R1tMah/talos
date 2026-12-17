"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, useState } from "react";
import { GroupIcon } from "@/components/GroupIcon";
import { GroupCardDataSource } from "@/components/GroupCardDataSource";
import { GroupSheet } from "@/components/GroupSheet";
import { IconBack } from "@/components/Icons";
import { PageSkeleton } from "@/components/Skeleton";
import { EmptyState, Segmented } from "@/components/ui";
import { useArchivedTabs } from "@/lib/archivedTabs";
import { groupCardShown } from "@/lib/groupCardShown";
import { GroupHostContext } from "@/lib/GroupHostContext";
import { useFeatures } from "@/lib/features/useFeatures";
import { useCardTitles } from "@/lib/useCardTitles";
import { useDashboardOrder } from "@/lib/useDashboardOrder";
import { useIsOwner } from "@/lib/useIsOwner";
import { useOneShotGroupSave } from "@/lib/useOneShotGroupSave";
import { useTrackerGroupList } from "@/lib/useTrackerGroupList";
import { GroupMember } from "./GroupMember";

/** A custom group's page: its members' own screens behind one switch. */
export function GroupPage({ id, initial }: { id: string; initial: string | null }) {
  const router = useRouter();
  const { groups, failed, reload } = useTrackerGroupList();
  const { order, replace } = useDashboardOrder();
  const { archived } = useArchivedTabs();
  const owner = useIsOwner();
  const features = useFeatures();
  const { allCards, titleOf, customJournalIds } = useCardTitles();
  const [picked, setPicked] = useState(initial);
  const [editing, setEditing] = useState(false);
  const actions = useOneShotGroupSave({ order, groups, customJournalIds, reload, replaceOrder: replace });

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
  const shown = group.memberIds.filter((m) => titleOf(m) && groupCardShown(m, archived, owner, features));
  const current = picked && shown.includes(picked) ? picked : shown[0];

  function pick(card: string) {
    setPicked(card);
    window.history.replaceState(null, "", `/tabs/group/${id}?tab=${encodeURIComponent(card)}`);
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
            options={shown.map((m) => ({ value: m, label: titleOf(m) ?? m }))} />
        )}
      </div>
      {current ? (
        <GroupHostContext.Provider value>
          <Suspense fallback={<PageSkeleton />}>
            <GroupMember key={current} card={current} />
          </Suspense>
        </GroupHostContext.Provider>
      ) : (
        <main className="screen"><EmptyState text="Every tracker in this group is archived. Restore one from Hidden trackers on Home." /></main>
      )}
      {editing && (
        <GroupCardDataSource>
          <GroupSheet
            titleOf={(id) => titleOf(id) ?? id}
            initial={{ group, members: group.memberIds }}
            available={allCards}
            layout={{ order: order ?? [], groups: groups!, customJournalIds }}
            onSave={(values) => actions.edit(group.id, values)}
            onUngroup={async () => {
              if (!await actions.ungroup(group.id)) return false;
              router.replace("/tabs");
              return true;
            }}
            onClose={() => setEditing(false)}
          />
        </GroupCardDataSource>
      )}
    </>
  );
}
