"use client";

// Inbox updates: when the scan found an application email, a banner asks about it on any
// screen ("Did you get a rejection from Ramp?"). Yes applies the change to Applications
// (and Callbacks, for an OA or interview); No drops it. One at a time, oldest first.

import { useCallback, useEffect, useRef, useState } from "react";
import { bannerDetail, bannerText, type PendingUpdate } from "@/lib/inbox";
import { readInbox } from "@/lib/readInbox";
import { useAiOff } from "@/lib/ai/useAiOff";
import { shownUnlessOff } from "@/lib/features/shownUnlessOff";
import { useFeatures } from "@/lib/features/useFeatures";
import { dataChanged, showToast } from "@/lib/undo";
import { createClient } from "@/utils/supabase/client";
import { IconX } from "./Icons";
import { LoadFailed } from "./LoadFailed";

export function InboxBanner() {
  // Claude labels the emails: with AI or Google off there's no scan, so nothing to ask about.
  const aiOff = useAiOff() === true;
  const googleOff = !shownUnlessOff(useFeatures(), "google");
  const [items, setItems] = useState<PendingUpdate[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const retry = useRef<ReturnType<typeof setTimeout> | null>(null);

  // A read can fail for a moment (a token being refreshed as the app comes back), so one
  // failure retries quietly; only a second shows the card, which floats over the page and
  // so can be dismissed.
  const load = useCallback(async (quietRetry = true) => {
    if (retry.current) clearTimeout(retry.current);
    retry.current = null;
    const r = await readInbox(createClient());
    if (r.status === "ok") {
      setItems(r.items);
      setFailed(false);
    } else if (r.status === "signed_out") {
      setItems([]);
      setFailed(false);
    } else if (quietRetry) {
      retry.current = setTimeout(() => void load(false), 3000);
    } else {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
    const onShow = () => document.visibilityState === "visible" && void load();
    document.addEventListener("visibilitychange", onShow);
    // It lives in the root layout, which /login shares and which stays mounted after signing
    // in, so it reads again when the session changes rather than keeping a signed-out result.
    const { data: sub } = createClient().auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN" || event === "SIGNED_OUT") void load();
    });
    return () => {
      document.removeEventListener("visibilitychange", onShow);
      sub.subscription.unsubscribe();
      if (retry.current) clearTimeout(retry.current);
    };
  }, [load]);

  if (aiOff || googleOff) return null;
  const u = items[0];
  // Updates already showing stay up; with none, a failed read must not look like "no updates".
  if (!u && failed) {
    return (
      <div className="inbox-banner card">
        <div className="inbox-banner-head">
          <span className="label">From your inbox</span>
          <button type="button" className="icon-btn" aria-label="Dismiss" onClick={() => setFailed(false)}>
            <IconX />
          </button>
        </div>
        <LoadFailed onRetry={() => void load(false)} />
      </div>
    );
  }
  if (!u) return null;

  const done = () => setItems((xs) => xs.slice(1));
  const yes = async () => {
    setBusy(true);
    const { data, error } = await createClient().rpc("apply_inbox_update", { p_id: u.id });
    setBusy(false);
    const status = (data as { status?: string } | null)?.status;
    if (error || status !== "saved") {
      if (status === "not_found") return done(); // handled elsewhere already
      return showToast({ text: "Couldn't update Applications.", tone: "error" });
    }
    done();
    dataChanged();
    showToast({ text: `${u.company}: ${u.proposed_status}`, tone: "ok" });
  };
  const no = async () => {
    setBusy(true);
    const { error } = await createClient().from("pending_inbox_updates").delete().eq("id", u.id);
    setBusy(false);
    if (error) return showToast({ text: "Couldn't dismiss it.", tone: "error" });
    done();
  };

  return (
    <div className="inbox-banner card" role="alert">
      <div className="inbox-banner-head">
        <span className="label">From your inbox{items.length > 1 ? ` · 1 of ${items.length}` : ""}</span>
      </div>
      <span className="inbox-banner-q">{bannerText(u)}</span>
      <span className="faint inbox-banner-sub">{bannerDetail(u)}</span>
      {(u.subject || u.sender) && (
        <span className="faint inbox-banner-mail" title={u.sender ?? undefined}>
          “{u.subject || "(no subject)"}”{u.sender ? ` · ${u.sender.replace(/\s*<.*>$/, "")}` : ""}
        </span>
      )}
      <div className="rc-actions">
        <button type="button" className="btn btn-primary btn-sm" onClick={yes} disabled={busy}>
          Yes, update
        </button>
        <button type="button" className="btn btn-sm" onClick={no} disabled={busy}>
          No, ignore
        </button>
      </div>
    </div>
  );
}
