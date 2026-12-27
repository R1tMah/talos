"use client";

import { useCallback, useMemo, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import type { CardPart } from "./CardPart";
import { createDraftGroup } from "./createDraftGroup";
import type { DashboardDraft } from "./dashboardDraft";
import { dashboardDraftChanges } from "./dashboardDraftChanges";
import { editDraftGroup } from "./editDraftGroup";
import type { CardConfig } from "./homeCards";
import { moveDraftCard } from "./moveDraftCard";
import { pickDraftTrackers } from "./pickDraftTrackers";
import { reorderDashboardSection } from "./reorderDashboardSection";
import { restoreDraftTab } from "./restoreDraftTab";
import type { RestoreTarget } from "./RestoreTarget";
import { SEED_MARKER } from "./seedGroups";
import { setDraftArchived } from "./setDraftArchived";
import { resetDraftCard } from "./resetDraftCard";
import { setDraftCardName } from "./setDraftCardName";
import { setDraftCardRows } from "./setDraftCardRows";
import type { TrackerGroup } from "./trackerGroup";
import { ungroupDraftGroup } from "./ungroupDraftGroup";
import { useDashboardOrder } from "./useDashboardOrder";
import type { GroupValues } from "./useGroupActions";
import { withoutUnknownTab } from "./withoutUnknownTab";

/**
 * One dashboard edit session. `edit()` copies the saved layout (order, groups, stat picks, archived
 * trackers) into a draft, or, given `start`, the draft that turns the saved layout into (onboarding
 * opens on the trackers picked for this user); every operation changes only the draft; `done()` saves it all in one
 * transaction (save_dashboard_layout) and `cancel()` drops it. `view` is what Home shows: the draft
 * while editing, the saved layout otherwise (null until order, groups and archive are known; the
 * last known ones count, lib/lastKnown.ts). `saved`, which an edit starts from, waits for this
 * visit's reads of the order and groups, so an edit never saves on top of an old layout.
 * The dashboard order is loaded here; `order`, `orderFailed`, `fresh` and `replaceOrder` are for
 * the first-load grouping, which saves outside an edit and so waits for `fresh` too.
 */
export function useDashboardDraft({ groups, groupsFresh, reloadGroups, archived, reloadArchived, homeCards, replaceHomeCards, customJournalIds }: {
  groups: TrackerGroup[] | null;
  /** Whether `groups` came from a read on this visit, not only from what this device remembered. */
  groupsFresh: boolean;
  reloadGroups: () => Promise<boolean>;
  archived: ReadonlySet<string> | null;
  reloadArchived: () => Promise<void>;
  /** The saved picks, or null when they couldn't be read (the edit then leaves them alone). */
  homeCards: CardConfig | null;
  replaceHomeCards: (config: CardConfig) => void;
  customJournalIds: readonly string[];
}) {
  const { order, failed: orderFailed, fresh: orderFresh, replace: replaceOrder } = useDashboardOrder({ cached: true });
  const fresh = orderFresh && groupsFresh;
  // `start` is the draft as it opened, which `dirty` compares with: changes made in the session, not
  // the ones it opened with. `base` is what's saved, which Done compares with.
  const [session, setSession] = useState<{ base: DashboardDraft; start: DashboardDraft; draft: DashboardDraft } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);

  const shown = useMemo<DashboardDraft | null>(() => (order && groups && archived
    ? { order, groups, homeCards, archived: [...archived].sort() }
    : null), [order, groups, archived, homeCards]);
  const saved = fresh ? shown : null;

  const change = useCallback((op: (d: DashboardDraft) => DashboardDraft) => {
    setSession((s) => s && { ...s, draft: op(s.draft) });
  }, []);

  const edit = useCallback((start?: (saved: DashboardDraft) => DashboardDraft) => {
    if (!saved) return;
    setError(false);
    const draft = start ? start(saved) : saved;
    setSession({ base: saved, start: draft, draft });
  }, [saved]);

  const cancel = useCallback(() => {
    if (saving) return;
    setError(false);
    setSession(null);
  }, [saving]);

  const done = useCallback(async () => {
    if (!session || saving) return false;
    const args = dashboardDraftChanges(session.base, session.draft);
    if (!args) {
      setSession(null);
      return true;
    }
    setSaving(true);
    setError(false);
    try {
      let sent = args;
      for (;;) {
        const { error } = await createClient().rpc("save_dashboard_layout", sent);
        if (!error) break;
        const retry = withoutUnknownTab(sent, error.message);
        if (!retry) throw error;
        sent = retry;
      }
      replaceOrder(session.draft.order);
      if (session.draft.homeCards) replaceHomeCards(session.draft.homeCards);
      // Shown from the draft until the saved groups and archive are read back, so nothing flickers.
      await Promise.all([reloadGroups().catch(() => false), args.p_archive.length || args.p_unarchive.length ? reloadArchived().catch(() => {}) : null]);
      setSession(null);
      return true;
    } catch {
      setError(true);
      return false;
    } finally {
      setSaving(false);
    }
  }, [session, saving, replaceOrder, replaceHomeCards, reloadGroups, reloadArchived]);

  const draft = session?.draft ?? null;
  return {
    order, orderFailed, fresh, replaceOrder,
    saved,
    view: draft ?? shown,
    draft,
    editing: !!session,
    dirty: !!session && dashboardDraftChanges(session.start, session.draft) !== null,
    saving,
    error,
    edit,
    cancel,
    done,
    /** One section's cards in their new order (as dashboardSections lists them). */
    reorder: useCallback((ids: string[]) => change((d) => ({ ...d, order: reorderDashboardSection(d.order, ids) })), [change]),
    moveTo: useCallback((card: string, to: "main" | "once") => change((d) => moveDraftCard(d, card, to, customJournalIds)), [change, customJournalIds]),
    setArchived: useCallback((tab: string, on: boolean) => change((d) => setDraftArchived(d, tab, on, customJournalIds)), [change, customJournalIds]),
    /** Answers the new group's id. */
    createGroup: useCallback((v: GroupValues) => {
      const id = crypto.randomUUID();
      change((d) => createDraftGroup(d, { id, ...v }, customJournalIds));
      return id;
    }, [change, customJournalIds]),
    /** `also`: trackers that come back with it (lib/restoreDraftTab.ts). */
    restoreTab: useCallback((tab: string, to: RestoreTarget, also: readonly string[] = []) => change((d) => restoreDraftTab(d, tab, to, customJournalIds, also)), [change, customJournalIds]),
    editGroup: useCallback((id: string, v: GroupValues) => change((d) => editDraftGroup(d, id, v, customJournalIds)), [change, customJournalIds]),
    ungroup: useCallback((id: string) => change((d) => ungroupDraftGroup(d, id, customJournalIds)), [change, customJournalIds]),
    /** The tracker picker: of `among`, show those in `on` and archive the rest, moving nothing. */
    pickTrackers: useCallback((on: readonly string[], among: readonly string[]) => change((d) => pickDraftTrackers(d, on, among)), [change]),
    setCardRows: useCallback((card: string, keys: string[] | null) => change((d) => setDraftCardRows(d, card, keys)), [change]),
    /** One part of a card renamed (lib/CardPart.ts); empty puts the built-in text back. */
    setCardName: useCallback((card: string, part: CardPart, name: string) => change((d) => setDraftCardName(d, card, part, name)), [change]),
    /** One card's lines and names back to their defaults. */
    resetCard: useCallback((card: string) => change((d) => resetDraftCard(d, card)), [change]),
    /** Every card back to its default place; groups and archive stay. */
    restoreDefaults: useCallback(() => change((d) => ({ ...d, order: d.order.filter((id) => id === SEED_MARKER) })), [change]),
  };
}
