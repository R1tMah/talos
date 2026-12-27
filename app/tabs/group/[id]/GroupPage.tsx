"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, useId, useRef, useState } from "react";
import { GroupIcon } from "@/components/GroupIcon";
import { GroupCardDataSource } from "@/components/GroupCardDataSource";
import { GroupSheet } from "@/components/GroupSheet";
import { GroupSwitchPicker } from "@/components/GroupSwitchPicker";
import { IconBack } from "@/components/Icons";
import { RecruitingOverview } from "@/components/recruiting/RecruitingOverview";
import { PageSkeleton } from "@/components/Skeleton";
import { EmptyState, Segmented } from "@/components/ui";
import { useArchivedTabs } from "@/lib/archivedTabs";
import { groupableCard } from "@/lib/groupableCards";
import { groupCardId } from "@/lib/groupCardId";
import { groupCardShown } from "@/lib/groupCardShown";
import { groupNavigationCard } from "@/lib/groupNavigationCard";
import { groupSwitchKind } from "@/lib/groupSwitchKind";
import { GroupHostContext } from "@/lib/GroupHostContext";
import { groupOpening } from "@/lib/recruiting/overview/groupOpening";
import { overviewEntryPoints } from "@/lib/recruiting/overview/overviewEntryPoints";
import { RECRUITING_OVERVIEW } from "@/lib/recruiting/overview/RECRUITING_OVERVIEW";
import { useFeatures } from "@/lib/features/useFeatures";
import type { TabKey } from "@/lib/tabs";
import { TRACKER_INFO } from "@/lib/TRACKER_INFO";
import { useCardTitles } from "@/lib/useCardTitles";
import { useDashboardOrder } from "@/lib/useDashboardOrder";
import { useFitHeading } from "@/lib/useFitHeading";
import { useIsOwner } from "@/lib/useIsOwner";
import { useOneShotGroupSave } from "@/lib/useOneShotGroupSave";
import { useTrackerGroupList } from "@/lib/useTrackerGroupList";
import { GroupMember } from "./GroupMember";

/**
 * A custom group's page: its members' own screens behind one switch. A group holding Applications
 * opens on the Recruiting overview, the switch's first option.
 */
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
  const [menu, setMenu] = useState<HTMLDivElement | null>(null);
  const menuId = useId();
  const actions = useOneShotGroupSave({ order, groups, customJournalIds, reload, replaceOrder: replace });

  const group = groups?.find((g) => g.id === id);
  const heading = useRef<HTMLHeadingElement>(null);
  useFitHeading(heading, "var(--t-md)", group?.name);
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
  const { options: navigation, current } = groupOpening(picked, [...new Set(shown.map((card) => groupNavigationCard(card, shown)))], shown);
  const mergedNutritionCard = groupNavigationCard("nutrition", shown);
  const switchKind = groupSwitchKind(navigation.length);
  const switchValue = current ? groupNavigationCard(current, shown) : "";
  const switchOptions = navigation.map((card) => ({
    value: card,
    label: card === RECRUITING_OVERVIEW ? "Overview" : card === mergedNutritionCard ? "Nutrition" : titleOf(card) ?? card,
  }));

  /** `query` rides along for the member's screen to read on mount (Applications' ?view=). */
  function pick(card: string, query?: string) {
    setPicked(card);
    window.history.replaceState(null, "", `/tabs/group/${id}?tab=${encodeURIComponent(card)}${query ? `&${query}` : ""}`);
    window.scrollTo({ top: 0 });
  }

  return (
    <>
      <div className="group-strip">
        <div className="group-strip-head">
          <Link href="/tabs" className="back" aria-label="Back to Home"><IconBack /></Link>
          <span aria-hidden="true"><GroupIcon name={group.icon} /></span>
          <h1 ref={heading} className="group-strip-title">{group.name}</h1>
          <button
            type="button"
            className="btn group-menu-trigger"
            aria-label={`Options for ${group.name}`}
            popoverTarget={menuId}
            data-no-swipe=""
            onClick={(event) => {
              const box = event.currentTarget.getBoundingClientRect();
              if (menu) {
                menu.style.top = `${box.bottom + 4}px`;
                menu.style.right = `${document.documentElement.clientWidth - box.right}px`;
              }
            }}
          >
            <span aria-hidden="true">⋯</span>
          </button>
          <div ref={setMenu} id={menuId} popover="auto" className="group-actions-menu" data-no-swipe="">
            <button type="button" className="btn" popoverTarget={menuId} popoverTargetAction="hide"
              onClick={() => setEditing(true)} disabled={!order}>
              Edit group
            </button>
          </div>
        </div>
        {current && switchKind === "pills" && <Segmented scrollable value={switchValue} onChange={pick} options={switchOptions} />}
        {current && switchKind === "picker" && (
          <GroupSwitchPicker value={switchValue} onChange={pick}
            options={switchOptions.map((o) => ({
              ...o,
              icon: o.value === RECRUITING_OVERVIEW ? "grid" : TRACKER_INFO[o.value as TabKey]?.icon ?? groupableCard(o.value)?.icon,
            }))} />
        )}
      </div>
      {current ? (
        <GroupHostContext.Provider value={{ menu }}>
          <Suspense fallback={<PageSkeleton />}>
            {current === RECRUITING_OVERVIEW ? (
              <RecruitingOverview
                entries={overviewEntryPoints(shown, archived, owner, features)}
                titleOf={(card) => titleOf(card) ?? card}
                onOpen={pick}
              />
            ) : (
              <GroupMember key={current} card={current} />
            )}
          </Suspense>
        </GroupHostContext.Provider>
      ) : (
        <main className="screen"><EmptyState text="Every tracker in this group is hidden. Show one from Hidden trackers on Home." /></main>
      )}
      {editing && (
        <GroupCardDataSource>{(lineNames) => (
          <GroupSheet
            titleOf={(id) => titleOf(id) ?? id}
            initial={{ group, members: group.memberIds }}
            available={allCards}
            layout={{ order: order ?? [], groups: groups!, customJournalIds }}
            lineNames={lineNames ?? undefined}
            onSave={(values, { lines, unit }) => actions.edit(group.id, values,
              unit === undefined ? lines : [...lines, { card: groupCardId(group.id), part: { unit: true }, name: unit }])}
            onUngroup={async () => {
              if (!await actions.ungroup(group.id)) return false;
              router.replace("/tabs");
              return true;
            }}
            onClose={() => setEditing(false)}
          />
        )}</GroupCardDataSource>
      )}
    </>
  );
}
