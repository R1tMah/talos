"use client";

import { useState } from "react";
import type { DashboardDraftState } from "@/lib/DashboardDraftState";
import { IconChevron } from "./Icons";
import css from "./DashboardEdit.module.css";

/**
 * Done and Cancel while editing the dashboard, pinned to the top as the page scrolls. Done saves
 * the whole edit; Cancel drops it, asking first when something changed. Create group and Restore
 * defaults sit under it, out of the way. `hostActions` leaves Done and Cancel to the screen around
 * it (onboarding's Continue and Back), and folds Create group and Restore default order into a
 * More options disclosure, since a first dashboard needs neither.
 */
export function DashboardEditBar({ dash, onCreateGroup, hostActions = false }: { dash: DashboardDraftState; onCreateGroup: () => void; hostActions?: boolean }) {
  const [asking, setAsking] = useState(false);
  const busy = dash.saving;
  const secondary = (
    <div className={css.secondary}>
      <button type="button" className="btn btn-sm" disabled={busy} onClick={onCreateGroup}>Create group</button>
      <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={dash.restoreDefaults}>Restore default order</button>
    </div>
  );
  return (
    <>
      {!hostActions && <div className={css.bar} role="toolbar" aria-label="Editing dashboard">
        {asking ? (
          <>
            <span className={css.barText} role="alert">Discard your changes?</span>
            <button type="button" className="btn" onClick={() => setAsking(false)}>Keep editing</button>
            <button type="button" className="btn btn-primary" onClick={() => { setAsking(false); dash.cancel(); }}>Discard</button>
          </>
        ) : (
          <>
            <span className={css.barText}>Editing dashboard</span>
            <button type="button" className="btn" disabled={busy} onClick={() => (dash.dirty ? setAsking(true) : dash.cancel())}>Cancel</button>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void dash.done()}>{busy ? "Saving…" : "Done"}</button>
          </>
        )}
      </div>}
      {dash.error && <div role="alert">{hostActions ? "Couldn’t save your dashboard. Select Continue to try again." : "Couldn’t save your dashboard. Select Done to retry, or Cancel to go back."}</div>}
      {hostActions ? (
        <details className={css.more}>
          <summary>More options <IconChevron size={16} /></summary>
          {secondary}
        </details>
      ) : secondary}
    </>
  );
}
