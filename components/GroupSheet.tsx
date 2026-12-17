"use client";

import { useContext, useState } from "react";
import { Sheet } from "@/components/FormSheet";
import { GroupCard } from "@/components/GroupCard";
import { GroupIcon } from "@/components/GroupIcon";
import { GroupMemberOrder } from "@/components/GroupMemberOrder";
import { IconPicker } from "@/components/IconPicker";
import { StatsPicker } from "@/components/StatsPicker";
import { TrackerPicker } from "@/components/TrackerPicker";
import { cardStats } from "@/lib/cardStats";
import { defaultGroupName } from "@/lib/defaultGroupName";
import { defaultGroupStats } from "@/lib/defaultGroupStats";
import { GroupCardDataContext } from "@/lib/GroupCardDataContext";
import { groupStats } from "@/lib/groupStats";
import { keepMemberRows } from "@/lib/keepMemberRows";
import { trackerPickerSections } from "@/lib/trackerPickerSections";
import type { TrackerGroup } from "@/lib/trackerGroup";
import type { GroupValues } from "@/lib/useGroupActions";
import css from "./GroupSheet.module.css";

/**
 * Creates a group, or edits one: its name and icon, which trackers are in it (picked from every
 * tracker, by where each is now: picking one from another group moves it), their switch order,
 * and which of their stats its Home card shows. A live preview shows that card as Home will.
 *
 * `available` is every card that could be in it besides its members, including cards in other
 * groups. `layout` (the order and groups as they stand) sorts them by where they are; without it
 * they're one list. The preview and the "not on Home" filter need `GroupCardDataContext`: a card
 * with no title there (archived) isn't offered, and an archived member stays in the group unseen.
 */
export function GroupSheet({ titleOf, initial, available, layout, onSave, onUngroup, onClose }: {
  titleOf: (card: string) => string;
  /** Omit the group to create one; `members` then starts the checklist. */
  initial: { group?: { id?: string; name: string; icon: string; rows: GroupValues["rows"] }; members: string[] };
  available: string[];
  layout?: { order: string[]; groups: TrackerGroup[]; customJournalIds?: readonly string[] };
  onSave: (v: GroupValues) => Promise<boolean>;
  onUngroup?: () => Promise<boolean>;
  onClose: () => void;
}) {
  const data = useContext(GroupCardDataContext);
  const onHome = (card: string) => !data || data.titleOf(card) !== undefined;
  const editing = !!initial.group;
  const [kept] = useState(() => initial.members.filter((m) => !onHome(m)));
  const [members, setMembers] = useState(() => initial.members.filter(onHome));
  const [name, setName] = useState<string | null>(initial.group?.name ?? null);
  const [icon, setIcon] = useState(initial.group?.icon ?? "grid");
  const [rows, setRows] = useState<GroupValues["rows"]>(initial.group?.rows ?? {});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [confirmUngroup, setConfirmUngroup] = useState(false);

  // A new group is named after its cards until the user types a name.
  const shownName = name ?? defaultGroupName(members.map(titleOf));
  const valid = members.length >= (editing ? 1 : 2) && shownName.trim().length > 0;
  const memberIds = [...members, ...kept];
  const offered = [...new Set([...initial.members, ...available])].filter(onHome);
  const sections = layout
    ? trackerPickerSections({ offered, groups: layout.groups, order: layout.order, customJournalIds: layout.customJournalIds, editing: initial.group?.id, titleOf })
    : [{ key: "all", label: "Trackers", trackers: offered.map((id) => ({ id, title: titleOf(id), from: null })) }];

  async function run(action: () => Promise<boolean>) {
    if (busy) return;
    setBusy(true);
    setError(false);
    if (await action()) onClose();
    else {
      setError(true);
      setBusy(false);
    }
  }

  // Without Home's card data, a member of an older group with nothing picked is taken to show its
  // first default row, as it does unless Settings changed that card.
  const shownKeys = data?.ownKeys ?? ((card: string) => cardStats(card).filter((r) => r.on).map((r) => r.key));
  const shownStats = groupStats(members, rows, shownKeys);
  const statOptions = members.map((card) => ({ card, title: titleOf(card), stats: cardStats(card) })).filter((o) => o.stats.length);

  return (
    <Sheet title={editing ? "Edit group" : "New group"} onClose={onClose}>
      <form onSubmit={(e) => {
        e.preventDefault();
        if (valid) void run(() => onSave({ name: shownName.trim(), icon, memberIds, rows: keepMemberRows(rows, memberIds) }));
      }}>
        <div className="field">
          <label className="label" htmlFor="group-name">Name</label>
          <input id="group-name" className="input" maxLength={40} value={shownName} onChange={(e) => setName(e.target.value)} />
        </div>

        <div className="field">
          <span className="label" id="group-icon-label">Icon</span>
          <IconPicker value={icon} onChange={setIcon} labelId="group-icon-label" />
        </div>

        {data && members.length > 0 && (
          <div className="field">
            <span className="label">On Home</span>
            {/* A picture of the card: it isn't a link while it's only a preview. */}
            <div className={`grid-2 ${css.preview}`} inert>
              <GroupCard group={{ id: initial.group?.id ?? "new", memberIds, rows: keepMemberRows(rows, memberIds) }}
                data={data} title={shownName.trim() || "Group"} icon={<GroupIcon name={icon} />} />
            </div>
          </div>
        )}

        <div className="field">
          <span className="label">Trackers</span>
          {sections.length === 0 && <span className="faint">No trackers to group.</span>}
          <TrackerPicker sections={sections} picked={new Set(members)}
            onToggle={(card, on) => setMembers(on ? [...members.filter((m) => m !== card), card] : members.filter((m) => m !== card))} />
          {!editing && members.length < 2 && <span className="faint">Pick at least two.</span>}
        </div>

        {members.length > 0 && (
          <div className="field">
            <span className="label" id="group-order-label">Order in the group</span>
            <GroupMemberOrder members={members} titleOf={titleOf} onChange={setMembers} labelId="group-order-label" />
          </div>
        )}

        {statOptions.length > 0 && (
          <div className="field">
            <span className="label">Stats on the Home card</span>
            <StatsPicker options={statOptions}
              value={shownStats.customized ? shownStats.stats : null}
              defaults={defaultGroupStats(members)}
              onChange={(next) => setRows(next ? { stats: next } : {})}
              lead="The card's big number" />
          </div>
        )}

        <p className="faint" style={{ fontSize: "var(--t-xs)", margin: 0 }}>
          Grouping only changes where trackers are shown. Nothing is moved or deleted.
        </p>
        {error && <p role="alert" style={{ color: "var(--danger)", fontSize: "var(--t-sm)" }}>Couldn’t save. Try again.</p>}

        <div className="sheet-actions">
          {onUngroup && (confirmUngroup ? (
            <button type="button" className="btn" disabled={busy} onClick={() => void run(onUngroup)}>Confirm: ungroup</button>
          ) : (
            <button type="button" className="btn" disabled={busy} onClick={() => setConfirmUngroup(true)}>Ungroup</button>
          ))}
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy || !valid}>{editing ? "Save" : "Create group"}</button>
        </div>
      </form>
    </Sheet>
  );
}
