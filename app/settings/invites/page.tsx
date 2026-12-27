"use client";

import { useCallback, useEffect, useState } from "react";
import { InviteShareButton } from "@/components/InviteShareButton";
import { ScreenHeader } from "@/components/ui";
import { addInvite, type Invite } from "@/lib/invites/addInvite";
import { createClient } from "@/utils/supabase/client";

type Out = { status?: string; detail?: string } | null;

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });

const inviteSummary = (i: Invite, reused: boolean) =>
  i.used_at
    ? `${i.email} has signed up already.`
    : `${i.email} ${reused ? "was already invited" : "is invited"}${i.ai_enabled === false ? ", AI off" : ""}. Send them their link: it works with any email they sign up with.`;

/**
 * Settings > Invites, the owner's only: who may sign up. Signing up with an email not on the
 * list is refused by the auth hook (public.before_user_created). Each invite's link carries its
 * code, which lets a friend sign up with another address than the one invited. The database
 * refuses anyone else. An invite whose email is a beta candidate's account email shows their name.
 */
export default function InvitesPage() {
  const [rows, setRows] = useState<Invite[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [email, setEmail] = useState("");
  const [ai, setAi] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; ok: boolean } | null>(null);
  const [justInvited, setJustInvited] = useState<{ invite: Invite; reused: boolean } | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setFailed(false);
    const db = createClient();
    const [inv, cand] = await Promise.all([
      db.from("invites").select("*").is("deleted_at", null).order("invited_at", { ascending: false }),
      db.from("beta_candidates").select("name, account_email").is("deleted_at", null).not("account_email", "is", null),
    ]);
    if (inv.error) setFailed(true);
    else setRows(inv.data ?? []);
    // Names are a nicety: a failed read just leaves them off.
    if (!cand.error) setNames(Object.fromEntries((cand.data ?? []).map((c) => [c.account_email!.toLowerCase(), c.name])));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const act = async (call: () => PromiseLike<{ data: unknown; error: unknown }>, done: string) => {
    setBusy(true);
    setNotice(null);
    const { data, error } = await call();
    const out = data as Out;
    const ok = !error && out?.status === "saved";
    setNotice(ok ? { text: done, ok: true } : { text: out?.detail ?? "Failed.", ok: false });
    setBusy(false);
    await load();
    return ok;
  };

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const to = email.trim().toLowerCase();
    if (!to) return;
    setBusy(true);
    setNotice(null);
    setJustInvited(null);
    const out = await addInvite(to, ai);
    setBusy(false);
    if (out.status === "error") {
      setNotice({ text: out.detail, ok: false });
      return;
    }
    setJustInvited({ invite: out.invite, reused: out.status === "unchanged" });
    setEmail("");
    setAi(true);
    await load();
  };

  const remove = (i: Invite) => {
    if (!window.confirm(`Remove the invite for ${i.email}?${i.used_at ? " They've signed up already: their account stays." : ""}`)) return;
    if (justInvited?.invite.id === i.id) setJustInvited(null);
    act(() => createClient().rpc("remove_invite", { p_id: i.id }), `Removed ${i.email}.`);
  };

  return (
    <main className="screen">
      <ScreenHeader title="Invites" back="/settings/app" />

      <form className="card list" onSubmit={add}>
        <label className="row">
          <input
            className="input" type="email" inputMode="email" autoCapitalize="none" autoComplete="off" placeholder="friend@example.com"
            aria-label="Email to invite" value={email} onChange={(e) => setEmail(e.target.value)} style={{ flex: 1 }}
          />
          <button type="submit" className="btn btn-sm btn-primary" disabled={busy || !email.trim()}>
            Invite
          </button>
        </label>
        {/* Off: they start in no-AI mode (Settings > Users turns it back on). */}
        <label className="row" style={{ gap: "var(--s-2)" }}>
          <input type="checkbox" checked={ai} onChange={(e) => setAi(e.target.checked)} />
          <span className="row-label">AI on</span>
        </label>
      </form>
      {justInvited ? (
        <div className="card pad" role="status">
          <p style={{ margin: "0 0 var(--s-3)" }}>
            {inviteSummary(justInvited.invite, justInvited.reused)}
          </p>
          {!justInvited.invite.used_at && <InviteShareButton code={justInvited.invite.code} email={justInvited.invite.email} primary block />}
        </div>
      ) : (
        <p className="muted" style={{ fontSize: "var(--t-sm)", margin: "0 var(--s-4)" }}>
          Each invite has its own link. Share it, and they can sign up with any email.
        </p>
      )}

      {notice && (
        <p role={notice.ok ? "status" : "alert"} style={{ color: notice.ok ? "var(--text-2)" : "var(--danger)", fontSize: "var(--t-sm)", margin: "0 var(--s-4)" }}>
          {notice.text}
        </p>
      )}

      {failed ? (
        <p role="alert" className="muted">
          Failed.{" "}
          <button type="button" className="btn btn-sm" onClick={load}>
            Retry
          </button>
        </p>
      ) : !rows ? (
        <p className="faint">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="muted" style={{ margin: "0 var(--s-4)" }}>No invites yet.</p>
      ) : (
        <div className="card list">
          {rows.map((i) => (
            <div key={i.id} className="row">
              <span className="row-label">
                {names[i.email] ? `${names[i.email]} · ${i.email}` : i.email}
                <span className="cell-sub" style={{ display: "block" }}>
                  {i.used_at ? `Signed up ${day(i.used_at)}` : `Not used yet · code ${i.code}`} · invited {day(i.invited_at)}
                  {i.ai_enabled === false && " · AI off"}
                </span>
              </span>
              {!i.used_at && <InviteShareButton code={i.code} email={i.email} />}
              <button type="button" className="btn btn-sm" disabled={busy} onClick={() => remove(i)} aria-label={`Remove ${i.email}`}>
                Remove
              </button>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
