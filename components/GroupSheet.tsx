"use client";

import { useState } from "react";
import { Sheet } from "@/components/FormSheet";
import { GroupIcon } from "@/components/GroupIcon";
import { defaultGroupName } from "@/lib/defaultGroupName";
import { groupableCard } from "@/lib/groupableCards";
import { GROUP_ICON_NAMES } from "@/lib/groupIconNames";
import { groupRowOptions } from "@/lib/groupRowOptions";
import { moveDashboardCard } from "@/lib/moveDashboardCard";
import type { GroupValues } from "@/lib/useGroupActions";

const titleOf = (id: string) => groupableCard(id)?.title ?? id;

/**
 * Creates a group, or edits one: name, icon, which cards are in it and in what order, and which
 * of each card's rows show on the group's Home card. `available` is every card that could be in
 * it (cards already in another group are left out by the caller).
 */
export function GroupSheet({ initial, available, onSave, onUngroup, onClose }: {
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

  function toggleRow(card: string, key: string, on: boolean) {
    const options = groupRowOptions(card).map((o) => o.key);
    const picked = new Set(rows[card] ?? []);
    if (on) picked.add(key);
    else picked.delete(key);
    setRows({ ...rows, [card]: options.filter((k) => picked.has(k)) });
  }

  return (
    <Sheet title={editing ? "Edit group" : "New group"} onClose={onClose}>
      <form onSubmit={(e) => {
        e.preventDefault();
        if (valid) void run(() => onSave({ name: shownName.trim(), icon, memberIds: members, rows: Object.fromEntries(Object.entries(rows).filter(([card]) => members.includes(card))) }));
      }}>
        <div className="field">
          <label className="label" htmlFor="group-name">Name</label>
          <input id="group-name" className="input" maxLength={40} value={shownName} onChange={(e) => setName(e.target.value)} />
        </div>

        <div className="field">
          <span className="label" id="group-icon-label">Icon</span>
          <div role="group" aria-labelledby="group-icon-label" style={{ display: "flex", flexWrap: "wrap", gap: "var(--s-1)" }}>
            {GROUP_ICON_NAMES.map((n) => (
              <button key={n} type="button" className="chip" aria-pressed={icon === n} aria-label={n} title={n} onClick={() => setIcon(n)}>
                <GroupIcon name={n} size={20} />
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <span className="label">In this group (switch order)</span>
          {members.length === 0 && <span className="faint">Pick at least two cards.</span>}
          {members.map((id, i) => {
            const options = groupRowOptions(id);
            return (
              <div key={id} style={{ display: "grid", gap: "var(--s-1)" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "var(--s-1)" }}>
                  <strong style={{ flex: 1 }}>{titleOf(id)}</strong>
                  <button type="button" className="btn btn-sm" aria-label={`Move ${titleOf(id)} earlier`} disabled={i === 0}
                    onClick={() => setMembers(moveDashboardCard(members, i, i - 1))}>↑</button>
                  <button type="button" className="btn btn-sm" aria-label={`Move ${titleOf(id)} later`} disabled={i === members.length - 1}
                    onClick={() => setMembers(moveDashboardCard(members, i, i + 1))}>↓</button>
                  <button type="button" className="btn btn-sm" aria-label={`Remove ${titleOf(id)} from the group`}
                    onClick={() => setMembers(members.filter((m) => m !== id))}>Remove</button>
                </div>
                {options.length > 0 && (
                  <details>
                    <summary className="faint">{rows[id] ? `Home card rows: ${rows[id]!.length} picked` : "Home card rows: first row"}</summary>
                    {options.map((o) => (
                      <label key={o.key} style={{ display: "flex", gap: "var(--s-2)", alignItems: "center", minHeight: 44 }}>
                        <input type="checkbox" checked={rows[id]?.includes(o.key) ?? false}
                          onChange={(e) => toggleRow(id, o.key, e.target.checked)} />
                        {o.label}
                      </label>
                    ))}
                    {rows[id] && (
                      <button type="button" className="btn btn-sm" onClick={() => {
                        const { [id]: _, ...rest } = rows;
                        setRows(rest);
                      }}>Back to first row</button>
                    )}
                  </details>
                )}
              </div>
            );
          })}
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
