"use client";

import { useCallback, useEffect, useState } from "react";
import { ScreenHeader } from "@/components/ui";
import type { Database } from "@/lib/database.types";
import { createClient } from "@/utils/supabase/client";

type Invite = Database["public"]["Tables"]["invites"]["Row"];
type Out = { status?: string; detail?: string } | null;

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });

/**
 * Settings > Invites, the owner's only: who may sign up. Signing up with an email not on the
 * list is refused by the auth hook (public.before_user_created). The code lets a friend sign
 * up with another address than the one invited. The database refuses anyone else.
 */
export default function InvitesPage() {
  const [rows, setRows] = useState<Invite[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [email, setEmail] = useState("");
  const [ai, setAi] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; ok: boolean } | null>(null);
  const [link, setLink] = useState("/login?invite");

  const load = useCallback(async () => {
    setFailed(false);
    const { data, error } = await createClient().from("invites").select("*").is("deleted_at", null).order("invited_at", { ascending: false });
    if (error) setFailed(true);
    else setRows(data ?? []);
  }, []);

  useEffect(() => {
    load();
    setLink(`${location.origin}/login?invite`);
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
    const to = email.trim();
    if (!to) return;
    if (await act(() => createClient().rpc("add_invite", { p_email: to, p_ai_enabled: ai }), `Invited ${to.toLowerCase()}${ai ? "" : ", AI off"}.`)) {
      setEmail("");
      setAi(true);
    }
  };

  const remove = (i: Invite) => {
    if (!window.confirm(`Remove the invite for ${i.email}?${i.used_at ? " They've signed up already: their account stays." : ""}`)) return;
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
      <p className="faint" style={{ fontSize: "var(--t-xs)", margin: "0 var(--s-4)" }}>
        Send them {link}. If they sign up with another
        email, they type the code.
      </p>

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
                {i.email}
                <span className="cell-sub" style={{ display: "block" }}>
                  {i.used_at ? `Signed up ${day(i.used_at)}` : `Not used yet · code ${i.code}`} · invited {day(i.invited_at)}
                  {i.ai_enabled === false && " · AI off"}
                </span>
              </span>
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
