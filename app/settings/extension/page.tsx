"use client";

import { useCallback, useEffect, useState } from "react";
import { ScreenHeader } from "@/components/ui";
import { createClient } from "@/utils/supabase/client";

type TokenRow = { id: string; created_at: string; last_used_at: string | null; revoked_at: string | null };

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) : "Never";

/**
 * Settings > Extension: the token the "Send this job to TALOS" Chrome extension signs in with.
 * A new token is shown once (only its hash is kept), and works only for /api/extension/*.
 * Revoking is immediate and can't be undone; create a new one instead.
 */
export default function ExtensionSettingsPage() {
  const [rows, setRows] = useState<TokenRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [fresh, setFresh] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; ok: boolean } | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    const { data, error } = await createClient()
      .from("extension_tokens")
      .select("id, created_at, last_used_at, revoked_at")
      .order("created_at", { ascending: false });
    if (error) setFailed(true);
    else setRows(data ?? []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const create = async () => {
    setBusy(true);
    setNotice(null);
    setCopied(false);
    const { data, error } = await (createClient().rpc as unknown as (f: string, a: object) => Promise<{ data: unknown; error: unknown }>)("create_extension_token", {});
    const out = data as { status?: string; token?: string } | null;
    if (error || out?.status !== "saved" || !out.token) setNotice({ text: "Failed to create a token.", ok: false });
    else setFresh(out.token);
    setBusy(false);
    await load();
  };

  const revoke = async (id: string) => {
    if (!window.confirm("Revoke this token? The extension stops working until you paste a new one.")) return;
    setBusy(true);
    setNotice(null);
    const { data, error } = await (createClient().rpc as unknown as (f: string, a: object) => Promise<{ data: unknown; error: unknown }>)("revoke_extension_token", { p_id: id });
    const out = data as { status?: string } | null;
    setNotice(error || out?.status !== "saved" ? { text: "Failed to revoke.", ok: false } : { text: "Revoked.", ok: true });
    setBusy(false);
    await load();
  };

  const copy = async () => {
    if (!fresh) return;
    try {
      await navigator.clipboard.writeText(fresh);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <main className="screen">
      <ScreenHeader title="Extension" back="/settings" />

      <p className="faint" style={{ fontSize: "var(--t-sm)", margin: "0 var(--s-4)" }}>
        The &ldquo;Send this job to TALOS&rdquo; Chrome extension saves a job posting&rsquo;s link, company, role and description
        after you check them in its popup. The next resume PDF you download from Overleaf within 2 hours is attached to that job,
        with an Undo in the notification. It signs in with a token from here. Treat the token like a password: it can add and
        undo to-apply items and applications and attach resume PDFs to them, and nothing else.
      </p>

      {notice && (
        <p role={notice.ok ? "status" : "alert"} style={{ color: notice.ok ? "var(--text-2)" : "var(--danger)", fontSize: "var(--t-sm)", margin: 0 }}>
          {notice.text}
        </p>
      )}

      {fresh && (
        <div className="card pad" role="status">
          <span className="label">New token. Copy it now; it won&rsquo;t be shown again.</span>
          <code style={{ display: "block", wordBreak: "break-all", margin: "var(--s-2) 0", fontSize: "var(--t-sm)" }}>{fresh}</code>
          <div style={{ display: "flex", gap: "var(--s-2)" }}>
            <button type="button" className="btn btn-sm" onClick={copy}>
              {copied ? "Copied" : "Copy"}
            </button>
            <button type="button" className="btn btn-sm" onClick={() => setFresh(null)}>
              Done
            </button>
          </div>
          <p className="faint" style={{ fontSize: "var(--t-xs)", marginBottom: 0 }}>
            Paste it in the extension&rsquo;s Options page (right-click the extension icon, then Options).
          </p>
        </div>
      )}

      <span className="label group-title">Tokens</span>
      {failed ? (
        <p role="alert" className="muted">
          Failed.{" "}
          <button type="button" className="btn btn-sm" onClick={load}>
            Retry
          </button>
        </p>
      ) : (
        <div className="card list">
          {rows?.length === 0 && (
            <div className="row">
              <span className="row-label muted">No tokens yet.</span>
            </div>
          )}
          {rows?.map((t) => (
            <div key={t.id} className="row">
              <span className="row-label">
                {t.revoked_at ? "Revoked" : "Active"}
                <span className="cell-sub" style={{ display: "block" }}>
                  Created {when(t.created_at)} · Last used {when(t.last_used_at)}
                  {t.revoked_at && ` · Revoked ${when(t.revoked_at)}`}
                </span>
              </span>
              {!t.revoked_at && (
                <button type="button" className="btn btn-sm" disabled={busy} onClick={() => revoke(t.id)}>
                  Revoke
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      <div style={{ margin: "0 var(--s-4)" }}>
        <button type="button" className="btn" disabled={busy} onClick={create}>
          Create token
        </button>
      </div>
    </main>
  );
}
