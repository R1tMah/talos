"use client";

import { useEffect, useState } from "react";
import { SettingsRow } from "@/components/SettingsRow";
import { AdvancedSettingsHeader } from "@/components/AdvancedSettingsHeader";
import { setWatchOn } from "@/lib/watch/setWatchOn";
import { useWatchOn } from "@/lib/watch/useWatchOn";
import { WATCH_ABOUT } from "@/lib/watch/WATCH_ABOUT";
import { useDataChanged } from "@/lib/undo";
import { createClient } from "@/utils/supabase/client";

/** How many things this user has added to Watch, shown or hidden; null while loading, "Failed" if the read fails. */
function useWatchCount() {
  const [count, setCount] = useState<number | "Failed" | null>(null);
  const load = () => {
    createClient().from("watch_sources").select("id", { count: "exact", head: true })
      .then(({ count: n, error }) => setCount(error || n == null ? "Failed" : n));
  };
  useDataChanged(load);
  useEffect(load, []);
  return count;
}

/**
 * Settings > Watch: where Watch is introduced (never in onboarding). What it is, its on/off
 * switch, and the way to what's on it. Off hides Watch and keeps everything added.
 */
export default function WatchSettingsPage() {
  const { on, failed } = useWatchOn();
  const count = useWatchCount();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const flip = async () => {
    if (on === null) return;
    setBusy(true);
    setError(null);
    if (!(await setWatchOn(!on))) setError(`Couldn't turn Watch ${on ? "off" : "on"}. Try again.`);
    setBusy(false);
  };

  const added = count === null ? undefined : count === "Failed" ? "Failed" : count === 0 ? "Nothing yet" : `${count} added`;

  return (
    <main className="screen">
      <AdvancedSettingsHeader title="Watch" />
      <div className="card pad">
        <p style={{ margin: 0 }}>{WATCH_ABOUT.what}</p>
        <p className="muted" style={{ margin: "var(--s-2) 0 0" }}>{WATCH_ABOUT.yours}</p>
      </div>
      <div className="card list">
        <div className="row">
          <span className="row-label">Watch</span>
          <button
            type="button" role="switch" className="switch" aria-checked={on ?? false} aria-label="Watch"
            disabled={on === null || busy} onClick={flip}
          />
        </div>
        <SettingsRow label={on === false ? "What you added (kept)" : "What's on Watch"} value={added} href="/watch" />
      </div>
      {(error || (failed && on === null)) && (
        <p role="alert" className="muted" style={{ color: "var(--danger)" }}>
          {error ?? "Couldn't load whether Watch is on."}
        </p>
      )}
    </main>
  );
}
