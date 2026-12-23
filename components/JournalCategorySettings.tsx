"use client";

import { useState } from "react";
import type { CustomJournal } from "@/lib/journals";
import { GROUP_ICON_NAMES } from "@/lib/groupIconNames";
import { journalsApi } from "@/lib/journalsData";
import { GroupIcon } from "./GroupIcon";

export function JournalCategorySettings({ journal, categories }: {
  journal: CustomJournal;
  categories: readonly CustomJournal[];
}) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const index = categories.findIndex((category) => category.id === journal.id);
  const earlier = categories[index - 1];
  const later = categories[index + 1];
  const pinned = journal.dashboard_pinned !== false;

  async function save(patch: { p_icon?: string; p_pinned?: boolean; p_before?: string }) {
    setBusy(true);
    setFailed(!(await journalsApi.updateCategory(journal.id, patch)));
    setBusy(false);
  }

  return (
    <>
      <label>
        <GroupIcon name={journal.icon ?? "book"} size={16} /> Icon{" "}
        <select value={journal.icon ?? "book"} disabled={busy} onChange={(event) => void save({ p_icon: event.target.value })}>
          {GROUP_ICON_NAMES.map((icon) => <option key={icon}>{icon}</option>)}
        </select>
      </label>
      <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => void save({ p_pinned: !pinned })}>
        {pinned ? "Unpin from Home" : "Pin to Home"}
      </button>
      <button type="button" className="btn btn-sm btn-ghost" disabled={busy || !earlier} onClick={() => void save({ p_before: earlier.id })}>Move earlier</button>
      <button type="button" className="btn btn-sm btn-ghost" disabled={busy || !later} onClick={() => void save({ p_before: later.id })}>Move later</button>
      {failed && <p role="alert">Couldn’t update the category.</p>}
    </>
  );
}
