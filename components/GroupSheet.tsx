"use client";

import { useState } from "react";
import { Sheet } from "@/components/FormSheet";
import { IconPicker } from "@/components/IconPicker";
import { defaultGroupName } from "@/lib/defaultGroupName";
import { StatsPicker } from "@/components/StatsPicker";
import { cardStats } from "@/lib/cardStats";
import { defaultGroupStats } from "@/lib/defaultGroupStats";
import { groupStats } from "@/lib/groupStats";
import { keepMemberRows } from "@/lib/keepMemberRows";
import { moveDashboardCard } from "@/lib/moveDashboardCard";
import type { GroupValues } from "@/lib/useGroupActions";

/**
 * Creates a group, or edits one: name, icon, which cards are in it and in what order, and which
 * of its members' stats its Home card shows, in what order. `available` is every card that could be in
 * it, including cards in another group: picking one moves it here.
 */
export function GroupSheet({ titleOf, initial, available, onSave, onUngroup, onClose }: {
  titleOf: (card: string) => string;
  /** Omit the group to create one; `members` then starts the checklist. */
  initial: { group?: { name: string; icon: string; rows: GroupValues["rows"] }; members: string[] };
  available: string[];
  onSave: (v: GroupValues) => Promise<boolean>;
  onUngroup?: () => Promise<boolean>;
  onClose: () => void;
}) {
  const editing = !!initial.group;
  const [members, setMembers] = useState(initial.members);
  const [name, setName] = useState<string | null>(initial.group?.name ?? null);
  const [icon, setIcon] = useState(initial.group?.icon ?? "grid");
  const [rows, setRows] = useState<GroupValues["rows"]>(initial.group?.rows ?? {});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [confirmUngroup, setConfirmUngroup] = useState(false);

  // A new group is named after its cards until the user types a name.
  const shownName = name ?? defaultGroupName(members.map(titleOf));
  const valid = members.length >= 2 && shownName.trim().length > 0;
  const addable = available.filter((id) => !members.includes(id));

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

  // Without Home's own-card picks at hand, a member of an older group with nothing picked is
  // taken to show its first default row, as it does unless Settings changed that card.
  const shownStats = groupStats(members, rows, (card) => cardStats(card).filter((r) => r.on).map((r) => r.key));
  const statOptions = members.map((card) => ({ card, title: titleOf(card), stats: cardStats(card) })).filter((o) => o.stats.length);

  return (
    <Sheet title={editing ? "Edit group" : "New group"} onClose={onClose}>
      <form onSubmit={(e) => {
        e.preventDefault();
        if (valid) void run(() => onSave({ name: shownName.trim(), icon, memberIds: members, rows: keepMemberRows(rows, members) }));
      }}>
        <div className="field">
          <label className="label" htmlFor="group-name">Name</label>
          <input id="group-name" className="input" maxLength={40} value={shownName} onChange={(e) => setName(e.target.value)} />
        </div>

        <div className="field">
          <span className="label" id="group-icon-label">Icon</span>
          <IconPicker value={icon} onChange={setIcon} labelId="group-icon-label" />
        </div>

        <div className="field">
          <span className="label">In this group (switch order)</span>
          {members.length === 0 && <span className="faint">Pick at least two cards.</span>}
          {members.map((id, i) => (
            <div key={id} style={{ display: "flex", alignItems: "center", gap: "var(--s-1)" }}>
              <strong style={{ flex: 1 }}>{titleOf(id)}</strong>
              <button type="button" className="btn btn-sm" aria-label={`Move ${titleOf(id)} earlier`} disabled={i === 0}
                onClick={() => setMembers(moveDashboardCard(members, i, i - 1))}>↑</button>
              <button type="button" className="btn btn-sm" aria-label={`Move ${titleOf(id)} later`} disabled={i === members.length - 1}
                onClick={() => setMembers(moveDashboardCard(members, i, i + 1))}>↓</button>
              <button type="button" className="btn btn-sm" aria-label={`Remove ${titleOf(id)} from the group`}
                onClick={() => setMembers(members.filter((m) => m !== id))}>Remove</button>
            </div>
          ))}
        </div>

        {addable.length > 0 && (
          <div className="field">
            <span className="label">Add a card</span>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--s-1)" }}>
              {addable.map((id) => (
                <button key={id} type="button" className="chip" aria-label={`Add ${titleOf(id)} to the group`}
                  onClick={() => setMembers([...members, id])}>+ {titleOf(id)}</button>
              ))}
            </div>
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
