"use client";

// Inbox updates: when the scan found an application email, a banner asks about it on any
// screen ("Did you get a rejection from Ramp?"). Yes applies the change to Applications
// (and Callbacks, for an assessment or interview), undoable from the toast; Edit corrects what was
// read first and comes back here; No drops it. Nothing changes without one of these taps.
// One at a time, oldest first.

import { useCallback, useEffect, useRef, useState } from "react";
import { bannerDetail, bannerText, EMAIL_KINDS, type EmailKind, type PendingUpdate } from "@/lib/inbox";
import { inboxDuplicateText } from "@/lib/inboxDuplicateText";
import { inboxEdit } from "@/lib/inboxEdit";
import { readInbox } from "@/lib/readInbox";
import { useAiOff } from "@/lib/ai/useAiOff";
import { shownUnlessOff } from "@/lib/features/shownUnlessOff";
import { useFeatures } from "@/lib/features/useFeatures";
import { dataChanged, revertAll, showToast, undo } from "@/lib/undo";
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
  const [editing, setEditing] = useState<{ id: string; kind: EmailKind; company: string; role: string; error: string | null } | null>(null);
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

  const done = () => {
    setEditing(null);
    setItems((xs) => xs.slice(1));
  };
  const yes = async () => {
    setBusy(true);
    const { data, error } = await createClient().rpc("apply_inbox_update", { p_id: u.id });
    setBusy(false);
    const out = data as { status?: string; application?: { action_id?: string | null } | null; callback?: { action_id?: string | null } | null } | null;
    if (error || out?.status !== "saved") {
      if (out?.status === "not_found") return done(); // handled elsewhere already
      return showToast({ text: "Couldn't update Applications.", tone: "error" });
    }
    done();
    dataChanged();
    const ids = [out.application?.action_id, out.callback?.action_id].filter((x): x is string => !!x);
    // One Undo takes back the status (or the new application) and the callback together.
    const run = ids.length > 1 ? () => void revertAll(ids, ids[0]) : () => void undo(ids[0]);
    showToast({ text: `${u.company}: ${u.proposed_status}`, tone: "ok", ...(ids.length ? { action: { label: "Undo", run } } : {}) });
  };
  // Edit writes the corrected values to the pending update and comes back to the question, read
  // again (with its duplicate check), so nothing is applied until Yes.
  const saveEdit = async () => {
    if (!editing) return;
    const e = inboxEdit(u, editing);
    if (!e.ok) return setEditing({ ...editing, error: e.error });
    setBusy(true);
    const { error } = await createClient().from("pending_inbox_updates").update(e.patch).eq("id", u.id);
    setBusy(false);
    if (error) return setEditing({ ...editing, error: "Couldn't save the change." });
    setEditing(null);
    await load(false);
  };
  const no = async () => {
    setBusy(true);
    const { error } = await createClient().from("pending_inbox_updates").delete().eq("id", u.id);
    setBusy(false);
    if (error) return showToast({ text: "Couldn't dismiss it.", tone: "error" });
    done();
  };

  const dup = inboxDuplicateText(u);
  const edit = editing?.id === u.id ? editing : null;
  if (edit) {
    return (
      <div className="inbox-banner card" role="dialog" aria-label="Edit inbox update">
        <div className="inbox-banner-head">
          <span className="label">Edit what the email says</span>
        </div>
        <form className="form" noValidate onSubmit={(ev) => (ev.preventDefault(), void saveEdit())}>
          <label className="field full">
            <span className="label">What happened</span>
            <select className="input" value={edit.kind} onChange={(ev) => setEditing({ ...edit, kind: ev.target.value as EmailKind, error: null })}>
              {EMAIL_KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
            </select>
          </label>
          {!u.application_id && (
            <>
              <label className="field full">
                <span className="label">Organization</span>
                <input className="input" value={edit.company} onChange={(ev) => setEditing({ ...edit, company: ev.target.value, error: null })} />
              </label>
              <label className="field full">
                <span className="label">Role</span>
                <input className="input" placeholder="Job title, if you know it" value={edit.role} onChange={(ev) => setEditing({ ...edit, role: ev.target.value, error: null })} />
              </label>
            </>
          )}
          {edit.error && <p role="alert" className="inbox-error">{edit.error}</p>}
          <div className="rc-actions">
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>Save changes</button>
            <button type="button" className="btn btn-sm" onClick={() => setEditing(null)} disabled={busy}>Cancel</button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="inbox-banner card" role="alert">
      <div className="inbox-banner-head">
        <span className="label">From your inbox{items.length > 1 ? ` · 1 of ${items.length}` : ""}</span>
      </div>
      <span className="inbox-banner-q">{bannerText(u)}</span>
      <span className="faint inbox-banner-sub">{bannerDetail(u)}</span>
      {dup && <span className="inbox-banner-sub inbox-banner-dup">{dup}</span>}
      {(u.subject || u.sender) && (
        <span className="faint inbox-banner-mail" title={u.sender ?? undefined}>
          “{u.subject || "(no subject)"}”{u.sender ? ` · ${u.sender.replace(/\s*<.*>$/, "")}` : ""}
        </span>
      )}
      <div className="rc-actions">
        <button type="button" className="btn btn-primary btn-sm" onClick={yes} disabled={busy}>
          Yes, update
        </button>
        <button type="button" className="btn btn-sm" onClick={() => setEditing({ id: u.id, kind: u.kind, company: u.company, role: u.role ?? "", error: null })} disabled={busy}>
          Edit
        </button>
        <button type="button" className="btn btn-sm" onClick={no} disabled={busy}>
          No, ignore
        </button>
      </div>
    </div>
  );
}

const KIND_LABEL: Record<EmailKind, string> = {
  confirmation: "Application received",
  oa_invite: "Assessment to complete",
  interview_invite: "Interview invite",
  rejection: "Rejection",
};
