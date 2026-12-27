"use client";

import { useContext, useEffect, useRef, useState } from "react";
import { Sheet } from "@/components/FormSheet";
import { GroupCard } from "@/components/GroupCard";
import { GroupIcon } from "@/components/GroupIcon";
import { IconPicker } from "@/components/IconPicker";
import { PickedTrackers } from "@/components/PickedTrackers";
import { StatsPicker } from "@/components/StatsPicker";
import { TrackerTree } from "@/components/TrackerTree";
import { UnitNameField } from "@/components/UnitNameField";
import type { CardNameChange } from "@/lib/CardNameChange";
import type { GroupLineNames } from "@/lib/GroupLineNames";
import { cardStats } from "@/lib/cardStats";
import { defaultGroupName } from "@/lib/defaultGroupName";
import { defaultGroupStats } from "@/lib/defaultGroupStats";
import { groupCardFace } from "@/lib/groupCardFace";
import { GroupCardDataContext } from "@/lib/GroupCardDataContext";
import { groupCardId } from "@/lib/groupCardId";
import { groupHeadUnit } from "@/lib/groupHeadUnit";
import { countLabel } from "@/lib/countLabel";
import { GROUP_ICON_OPTIONS } from "@/lib/groupIconOptions";
import type { GroupIconName } from "@/lib/groupIconNames";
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
export function GroupSheet({ titleOf, initial, available, layout, onSave, onUngroup, onClose, lineNames }: {
  titleOf: (card: string) => string;
  /** Omit the group to create one; `members` then starts the checklist. */
  initial: { group?: { id?: string; name: string; icon: string; rows: GroupValues["rows"] }; members: string[] };
  available: string[];
  layout?: { order: string[]; groups: TrackerGroup[]; customJournalIds?: readonly string[] };
  /**
   * `names` (with `lineNames` only): the names changed here, to save with the group. `unit` is the
   * group's unit, if typed: a new group has no id to key it by until it's made.
   */
  onSave: (v: GroupValues, names: { lines: CardNameChange[]; unit?: string }) => Promise<boolean>;
  onUngroup?: () => Promise<boolean>;
  onClose: () => void;
  /**
   * Lets each shown stat's line, each status or stage pill, and the unit after the group's big
   * number be renamed. A line's name belongs to its card, so it stays if the card leaves the group;
   * the unit is the group's own. Left out when the names couldn't be read.
   */
  lineNames?: GroupLineNames;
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
  const [iconOpen, setIconOpen] = useState(false);
  // Line names changed in this sheet, by `card\nkey` (and `\nof` for a status or stage pill); an empty one puts the built-in label back.
  const [renamed, setRenamed] = useState<Record<string, string>>({});
  // The group's unit as typed here, or undefined while untouched.
  const [unit, setUnit] = useState<string | undefined>(undefined);
  const iconButton = useRef<HTMLButtonElement>(null);
  const lastAction = useRef<(() => Promise<boolean>) | null>(null);
  // Opens where a member's line or pill already has a name, so it's plain where renaming lives.
  const [statsOpen] = useState(() => !!lineNames && initial.members.some((m) => lineNames.names[m]?.rows || lineNames.names[m]?.values));
  const iconPanel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (iconOpen) iconPanel.current?.querySelector("input")?.focus();
  }, [iconOpen]);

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
    lastAction.current = action;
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
  // Preparation offers only the sections whose tool is on: the rows Home has for it.
  const offeredStats = (card: string) => (card === "prep" && data ? cardStats(card).filter((r) => data.rowsOf(card).some((x) => x.key === r.key)) : cardStats(card));
  const statOptions = members.map((card) => ({ card, title: titleOf(card), stats: offeredStats(card) })).filter((o) => o.stats.length);

  const lineName = (card: string, key: string) => renamed[`${card}\n${key}`] ?? lineNames?.names[card]?.rows?.[key] ?? "";
  const pillName = (card: string, key: string, of: string) => renamed[`${card}\n${key}\n${of}`] ?? lineNames?.names[card]?.values?.[key]?.[of] ?? "";
  const fixed = (card: string, key: string) => !!cardStats(card).find((r) => r.key === key)?.namedByValue;
  // The preview shows the names as typed here, before the group saves.
  const previewData = data && lineNames ? {
    ...data,
    rowsOf: (card: string) => data.rowsOf(card).map((r) => {
      const pill = fixed(card, r.key);
      if (pill && r.of === undefined) return r;
      const typed = renamed[pill ? `${card}\n${r.key}\n${r.of}` : `${card}\n${r.key}`];
      if (typed === undefined) return r;
      const builtIn = pill ? lineNames.values(card, r.key).find((v) => v.of === r.of)?.label : lineNames.builtIn(card, r.key);
      return { ...r, label: typed || (builtIn ?? r.label) };
    }),
  } : data;
  const groupId = initial.group?.id;
  const savedUnit = groupId ? lineNames?.names[groupCardId(groupId)]?.unit ?? "" : "";
  // What the card says after its big number before it's renamed: only a group whose big number has one.
  const head = data && lineNames ? groupCardFace(memberIds.filter(onHome), keepMemberRows(rows, memberIds), previewData ?? data).head : null;
  const builtInUnit = head ? groupHeadUnit(head.row) : undefined;
  const counted = !!head && countLabel(head.row.label, 1) !== countLabel(head.row.label, 2);

  const iconLabel = GROUP_ICON_OPTIONS[icon as GroupIconName]?.label ?? GROUP_ICON_OPTIONS.grid.label;
  const fromOf = (card: string) => sections.flatMap((s) => s.trackers).find((t) => t.id === card)?.from ?? null;
  const toggle = (card: string, on: boolean) => setMembers(on ? [...members.filter((m) => m !== card), card] : members.filter((m) => m !== card));

  function closeIcons() {
    setIconOpen(false);
    iconButton.current?.focus();
  }

  return (
    <Sheet title={editing ? "Edit group" : "New group"} onClose={onClose}>
      <form className={css.form} onSubmit={(e) => {
        e.preventDefault();
        if (valid) void run(async () => {
          const lines = lineNames ? Object.entries(renamed).map(([id, name]) => {
            const [card, key, of] = id.split("\n");
            return { card, part: of === undefined ? key : { row: key, of }, name };
          }) : [];
          return onSave({ name: shownName.trim(), icon, memberIds, rows: keepMemberRows(rows, memberIds) }, { lines, unit: lineNames ? unit : undefined });
        });
      }}>
        <div className={css.top}>
          <button ref={iconButton} type="button" className={css.iconButton} aria-label={`Icon: ${iconLabel}. Change`}
            aria-expanded={iconOpen} onClick={() => (iconOpen ? closeIcons() : setIconOpen(true))}>
            <GroupIcon name={icon} size={22} />
          </button>
          <label className="visually-hidden" htmlFor="group-name">Name</label>
          <input id="group-name" className="input" maxLength={40} placeholder="Group name" value={shownName} onChange={(e) => setName(e.target.value)} />
        </div>

        {iconOpen && (
          // The picker's own Escape closes its list; one more puts it away.
          <div ref={iconPanel}
            onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeIcons(); } }}
            onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setIconOpen(false); }}>
            <span className="visually-hidden" id="group-icon-label">Icon</span>
            <IconPicker value={icon} onChange={(next) => { setIcon(next); closeIcons(); }} labelId="group-icon-label" />
          </div>
        )}

        {members.length > 0 ? (
          <div className={css.glance}>
            {data && (
              // A picture of the card: it isn't a link while it's only a preview.
              <div className={css.preview} inert aria-hidden="true">
                <GroupCard group={{ id: initial.group?.id ?? "new", memberIds, rows: keepMemberRows(rows, memberIds) }}
                  data={previewData ?? data} title={shownName.trim() || "Group"} icon={<GroupIcon name={icon} />} compact
                  unit={(unit ?? savedUnit) || undefined} />
              </div>
            )}
            <div className={css.pickedCol}>
              <PickedTrackers members={members} titleOf={titleOf} fromOf={fromOf} onRemove={(card) => toggle(card, false)} onReorder={setMembers} />
              {!editing && members.length === 1 && <span className="faint" style={{ fontSize: "var(--t-xs)" }}>Pick one more.</span>}
            </div>
          </div>
        ) : (
          <p className="faint" style={{ margin: 0, fontSize: "var(--t-sm)" }}>
            {sections.length ? (editing ? "Pick at least one tracker." : "Pick at least two trackers.") : "No trackers to group."}
          </p>
        )}

        {sections.length > 0 && <TrackerTree sections={sections} picked={new Set(members)} onToggle={toggle} startOpen={!editing && members.length < 2} />}

        {builtInUnit && <UnitNameField value={unit ?? savedUnit} builtIn={{ unit: builtInUnit, counted }} onChange={setUnit} />}

        {statOptions.length > 0 && (
          <details className={css.more} open={statsOpen || undefined}>
            <summary>{lineNames ? "Stats on the Home card · rename lines" : "Stats on the Home card"}</summary>
            <StatsPicker options={statOptions}
              value={shownStats.customized ? shownStats.stats : null}
              defaults={defaultGroupStats(members)}
              onChange={(next) => setRows(next ? { stats: next } : {})}
              lead="The card's big number"
              labels={lineNames && {
                of: (st) => (fixed(st.card, st.key)
                  ? lineNames.values(st.card, st.key).map((v) => ({ of: v.of, name: pillName(st.card, st.key, v.of), placeholder: v.label }))
                  : {
                    name: lineName(st.card, st.key),
                    placeholder: lineNames.builtIn(st.card, st.key) ?? cardStats(st.card).find((r) => r.key === st.key)?.label ?? st.key,
                  }),
                onChange: (st, name, of) => setRenamed((r) => ({ ...r, [of === undefined ? `${st.card}\n${st.key}` : `${st.card}\n${st.key}\n${of}`]: name })),
                renamed: false,
              }} />
          </details>
        )}

        <p className="faint" style={{ fontSize: "var(--t-xs)", margin: 0 }}>
          Grouping only changes where trackers are shown. Nothing is moved or deleted.
        </p>
        {error && (
          <p role="alert" style={{ color: "var(--danger)", fontSize: "var(--t-sm)", margin: 0 }}>
            Couldn’t save, so nothing changed.{" "}
            <button type="button" className="btn" disabled={busy} onClick={() => lastAction.current && void run(lastAction.current)}>Retry</button>
          </p>
        )}

        <div className={`sheet-actions ${css.actions}`}>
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
