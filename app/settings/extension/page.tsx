"use client";

import { useCallback, useEffect, useState } from "react";
import { ScreenHeader } from "@/components/ui";
import { createClient } from "@/utils/supabase/client";
import { connectExtension, type ConnectResult } from "@/lib/extension/connectExtension";
import { pingExtension } from "@/lib/extension/pingExtension";
import { sendToExtension } from "@/lib/extension/sendToExtension";
import { FLAGS } from "@/lib/flags";
import { detectDevice } from "@/lib/onboarding/detectDevice";
import { onboardingStore } from "@/lib/onboarding/onboardingStore";
import { useOnboardingState } from "@/lib/onboarding/useOnboardingState";

type TokenRow = { id: string; created_at: string; last_used_at: string | null; revoked_at: string | null };

const rpc = (f: string, a: object) =>
  (createClient().rpc as unknown as (f: string, a: object) => Promise<{ data: unknown; error: unknown }>)(f, a);

const connectNotice = (r: ConnectResult): { text: string; ok: boolean } => {
  switch (r.status) {
    case "connected":
      return { text: "Connected. The extension is signed in to this TALOS.", ok: true };
    case "not_installed":
      return { text: "The extension didn't answer. Check it's installed and turned on in this browser, then try again.", ok: false };
    case "create_failed":
      return { text: "Failed to create a token, so nothing was sent to the extension.", ok: false };
    case "send_failed":
      return r.revoked
        ? { text: "The extension didn't take the token. That token was revoked; try again.", ok: false }
        : { text: "The extension didn't take the token, and revoking it failed. Revoke the newest active token below, then try again.", ok: false };
  }
};

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) : "Never";

/**
 * Settings > Extension: the token the "Send this job to TALOS" Chrome extension signs in with.
 * Connect extension creates one and hands it straight to the installed extension, never on
 * screen; Create token is the paste fallback, shown once (only its hash is kept). A token works
 * only for /api/extension/*.
 * Revoking is immediate and can't be undone; create a new one instead.
 */
export default function ExtensionSettingsPage() {
  const [rows, setRows] = useState<TokenRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [fresh, setFresh] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; ok: boolean } | null>(null);
  const [copied, setCopied] = useState(false);
  // undefined while looking, null when the extension didn't answer, else its version.
  const [installed, setInstalled] = useState<string | null | undefined>(undefined);
  // Phones and tablets can't run Chrome extensions, so there's nothing to connect there.
  const [phone, setPhone] = useState<boolean | null>(null);
  const { state: onboarding, refresh: refreshOnboarding } = useOnboardingState(FLAGS.onboarding);

  const markExtensionDone = useCallback(async () => {
    if (!FLAGS.onboarding) return;
    await onboardingStore.tickChecklist(["extension"]).then(refreshOnboarding, () => {});
  }, [refreshOnboarding]);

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
    if (!FLAGS.onboarding || !rows || !onboarding || onboarding.checklistDone.includes("extension")) return;
    if (rows.some((r) => !r.revoked_at)) markExtensionDone();
  }, [rows, onboarding, markExtensionDone]);

  const ping = useCallback(async () => {
    setInstalled(undefined);
    setInstalled(await pingExtension(sendToExtension));
  }, []);

  useEffect(() => {
    load();
    const { userAgent, platform, maxTouchPoints } = navigator;
    const onPhone = detectDevice({ userAgent, platform, maxTouchPoints, standalone: false }) !== "desktop";
    setPhone(onPhone);
    if (!onPhone) ping();
  }, [load, ping]);

  const connect = async () => {
    setBusy(true);
    setNotice(null);
    setFresh(null);
    const result = await connectExtension({
      send: sendToExtension,
      createToken: async () => {
        const { data, error } = await rpc("create_extension_token", {});
        const out = data as { status?: string; token?: string; row?: { id?: string } } | null;
        return error || out?.status !== "saved" || !out.token || !out.row?.id ? null : { id: out.row.id, token: out.token };
      },
      revokeToken: async (id) => {
        const { data, error } = await rpc("revoke_extension_token", { p_id: id });
        return !error && (data as { status?: string } | null)?.status === "saved";
      },
      base: window.location.origin,
    });
    setNotice(connectNotice(result));
    if (result.status === "connected") await markExtensionDone();
    if (result.status === "not_installed") setInstalled(null);
    setBusy(false);
    await load();
  };

  const create = async () => {
    setBusy(true);
    setNotice(null);
    setCopied(false);
    const { data, error } = await rpc("create_extension_token", {});
    const out = data as { status?: string; token?: string } | null;
    if (error || out?.status !== "saved" || !out.token) setNotice({ text: "Failed to create a token.", ok: false });
    else {
      setFresh(out.token);
      await markExtensionDone();
    }
    setBusy(false);
    await load();
  };

  const revoke = async (id: string) => {
    if (!window.confirm("Revoke this token? The extension stops working until you connect it again.")) return;
    setBusy(true);
    setNotice(null);
    const { data, error } = await rpc("revoke_extension_token", { p_id: id });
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

      {phone && (
        <div className="card pad" role="status">
          <p style={{ margin: 0 }}>
            The extension runs in Chrome on a laptop or desktop, not on a phone or tablet. Open TALOS on your computer, go to
            Settings &rsaquo; Extension, and connect it there.
          </p>
        </div>
      )}

      {phone === false && (
        <>
          <span className="label group-title">Connect</span>
          <div className="card pad">
            {installed === undefined ? (
              <p className="muted" style={{ margin: 0 }}>Looking for the extension&hellip;</p>
            ) : installed ? (
              <p style={{ margin: 0 }}>Extension installed (version {installed}). Connect it to sign it in to this TALOS with a new token.</p>
            ) : (
              <p style={{ margin: 0 }}>
                The extension isn&rsquo;t installed in this browser, or this isn&rsquo;t Chrome. <a href="#install" onClick={() => document.getElementById("install")?.setAttribute("open", "")}>How to install it</a>.
              </p>
            )}
            <div style={{ display: "flex", gap: "var(--s-2)", marginTop: "var(--s-3)" }}>
              <button type="button" className="btn" disabled={busy || !installed} onClick={connect}>
                Connect extension
              </button>
              {installed === null && (
                <button type="button" className="btn btn-sm" disabled={busy} onClick={ping}>
                  Check again
                </button>
              )}
            </div>
          </div>
        </>
      )}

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

      {phone === false && (
        <>
          <div style={{ margin: "0 var(--s-4)" }}>
            <p className="faint" style={{ fontSize: "var(--t-sm)", marginTop: 0 }}>
              Or create a token and paste it in the extension&rsquo;s Options page yourself.
            </p>
            <button type="button" className="btn" disabled={busy} onClick={create}>
              Create token
            </button>
          </div>

          <details id="install" className="card pad">
            <summary>Install the extension</summary>
            <ol style={{ fontSize: "var(--t-sm)", paddingLeft: "var(--s-5)" }}>
              <li>Unzip the TALOS extension folder you were sent. Keep the folder somewhere it won&rsquo;t be deleted: Chrome runs it from there.</li>
              <li>In Chrome, type <code>chrome://extensions</code> in the address bar and press Enter.</li>
              <li>Turn on <strong>Developer mode</strong> (top right).</li>
              <li>Click <strong>Load unpacked</strong> and choose the unzipped folder (the one with manifest.json inside).</li>
              <li>Come back to this page, reload it, and click <strong>Connect extension</strong>.</li>
            </ol>
            <p className="faint" style={{ fontSize: "var(--t-xs)", marginBottom: 0 }}>
              Pin it with the puzzle-piece icon in Chrome&rsquo;s toolbar so it&rsquo;s one click away.
            </p>
          </details>
        </>
      )}
    </main>
  );
}
