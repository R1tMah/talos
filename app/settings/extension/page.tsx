"use client";

import { useCallback, useEffect, useState } from "react";
import { Disclosure } from "@/components/Disclosure";
import { IconCheck, IconDownload, IconKey, IconShield } from "@/components/Icons";
import { ScreenHeader } from "@/components/ui";
import { CONNECTABLE_ORIGINS } from "@/lib/extension/CONNECTABLE_ORIGINS";
import { createClient } from "@/utils/supabase/client";
import { connectNotice, connectWithSession } from "@/lib/extension/connectWithSession";
import { extensionBack } from "@/lib/extension/extensionBack";
import { pingExtension } from "@/lib/extension/pingExtension";
import { sendToExtension } from "@/lib/extension/sendToExtension";
import { FLAGS } from "@/lib/flags";
import { detectDevice } from "@/lib/onboarding/detectDevice";
import { onboardingStore } from "@/lib/onboarding/onboardingStore";
import { extensionFolds } from "@/lib/settingsFolds/extensionFolds";
import { useOnboardingState } from "@/lib/onboarding/useOnboardingState";
import f from "./extension.module.css";

type TokenRow = { id: string; created_at: string; last_used_at: string | null; revoked_at: string | null };

const rpc = (f: string, a: object) =>
  (createClient().rpc as unknown as (f: string, a: object) => Promise<{ data: unknown; error: unknown }>)(f, a);

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) : "Never";

/**
 * Settings > Integrations > Chrome add-on (also under Settings > Applications): the token the "Send this job to TALOS" Chrome extension signs in with.
 * Connect extension creates one and hands it straight to the installed extension, never on
 * screen; Create token is the paste fallback, shown once (only its hash is kept). A token works
 * only for /api/extension/*.
 * Revoking is immediate and can't be undone; create a new one instead.
 * The add-on is downloaded from here (/api/extension-package) and loaded unpacked. Connect only
 * works from the addresses the add-on answers (CONNECTABLE_ORIGINS); elsewhere the page says so
 * rather than reporting it missing. Connecting stays open; what it does, what it doesn't, tokens
 * and install are folds (extensionFolds says when the last two open themselves).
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
  // null until read; false on an address the add-on doesn't answer (it can't be found from there).
  const [reachable, setReachable] = useState<boolean | null>(null);
  // Read after mount, not with useSearchParams, so the page needs no Suspense boundary.
  const [back, setBack] = useState("/settings/integrations");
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
    setBack(extensionBack(window.location.search));
    load();
    const { userAgent, platform, maxTouchPoints } = navigator;
    const onPhone = detectDevice({ userAgent, platform, maxTouchPoints, standalone: false }) !== "desktop";
    setPhone(onPhone);
    const canReach = CONNECTABLE_ORIGINS.includes(window.location.origin);
    setReachable(canReach);
    if (!onPhone && canReach) ping();
  }, [load, ping]);

  const connect = async () => {
    setBusy(true);
    setNotice(null);
    setFresh(null);
    const result = await connectWithSession(window.location.origin);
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
    if (!window.confirm("Revoke this token? The add-on stops working until you connect it again.")) return;
    setBusy(true);
    setNotice(null);
    const { data, error } = await rpc("revoke_extension_token", { p_id: id });
    const out = data as { status?: string } | null;
    setNotice(error || out?.status !== "saved" ? { text: "Failed to revoke.", ok: false } : { text: "Revoked. The add-on can't save anything with that token now; Connect again to use it.", ok: true });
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

  const folds = extensionFolds({ rows, failed, installed, phone, reachable });

  return (
    <main className="screen">
      <ScreenHeader title="Chrome add-on" back={back} />

      <p className="faint" style={{ fontSize: "var(--t-sm)", margin: "0 var(--s-4)" }}>
        Optional. It fills in a job posting for you in Chrome on a computer. Add opportunity and Import CSV work without it.
      </p>

      {phone && (
        <div className="card pad" role="status">
          <p style={{ margin: 0 }}>
            The add-on runs in Chrome on a laptop or desktop, not on a phone or tablet. Open TALOS on your computer, go to
            Settings &rsaquo; Integrations &rsaquo; Chrome add-on, and connect it there.
          </p>
        </div>
      )}

      {phone === false && reachable === false && (
        <div className="card pad" role="status">
          <p style={{ margin: 0 }}>
            The add-on can&rsquo;t be connected from this address ({window.location.origin}). Chrome lets it talk only to{" "}
            {CONNECTABLE_ORIGINS.join(", ")}. Open this page there to
            connect, or create a token under Tokens and paste it in the add-on&rsquo;s Options.
          </p>
        </div>
      )}

      {phone === false && reachable && (
        <>
          <span className="label group-title">Connect</span>
          <div className="card pad">
            {installed === undefined ? (
              <p className="muted" style={{ margin: 0 }}>Looking for the add-on&hellip;</p>
            ) : installed ? (
              <p style={{ margin: 0 }}>The add-on is installed (version {installed}). Connect signs it in to your TALOS.</p>
            ) : (
              <p style={{ margin: 0 }}>
                The add-on isn&rsquo;t installed in this browser, or this isn&rsquo;t Chrome. <a href="#install" onClick={() => document.querySelector("#install details")?.setAttribute("open", "")}>How to install it</a>.
              </p>
            )}
            <div style={{ display: "flex", gap: "var(--s-2)", marginTop: "var(--s-3)" }}>
              <button type="button" className="btn" disabled={busy || !installed} onClick={connect}>
                Connect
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
            Paste it in the add-on&rsquo;s Options page (right-click its icon in Chrome, then Options).
          </p>
        </div>
      )}

      <Disclosure icon={<IconCheck size={18} />} title="What it does" summary="Fills in the posting you click it on; you save">
        <ul className={f.bullets}>
          <li>When you click its button on a posting, it reads that one page and fills in the link, organization, role, location, employment type and description for you to check and change.</li>
          <li>Nothing is saved until you press Add to to-apply or Mark applied in its window, and each save has an Undo.</li>
          <li>If you turn on Attach resumes in the add-on&rsquo;s options, the next resume PDF you download within 2 hours is attached to that job, with an Undo in the notification. New installs start with it off.</li>
        </ul>
      </Disclosure>

      <Disclosure icon={<IconShield size={18} />} title="What it doesn’t do" summary="No background reading, no LinkedIn, never applies">
        <ul className={f.bullets}>
          <li>It doesn&rsquo;t read pages in the background or pages you don&rsquo;t click it on.</li>
          <li>It never reads LinkedIn.</li>
          <li>It never applies, sends anything to an employer, or changes a status by itself.</li>
          <li>Its sign-in can add and undo to-apply items and applications and attach resume PDFs to them, and nothing else. Revoke it in Tokens at any time.</li>
        </ul>
      </Disclosure>

      <Disclosure icon={<IconKey size={18} />} title="Tokens" summary={folds.tokens.summary} open={folds.tokens.open}>
        {failed ? (
          <p role="alert" className="muted" style={{ margin: 0 }}>
            Couldn&rsquo;t load your tokens.{" "}
            <button type="button" className="btn btn-sm" onClick={load}>
              Retry
            </button>
          </p>
        ) : (
          !!rows?.length && (
            <ul className={f.tokens}>
              {rows.map((t) => (
                <li key={t.id} className={f.token}>
                  <span className={f.tokenText}>
                    {t.revoked_at ? "Revoked" : "Active"}
                    <span className="cell-sub" style={{ display: "block", whiteSpace: "normal" }}>
                      Created {when(t.created_at)} · Last used {when(t.last_used_at)}
                      {t.revoked_at && ` · Revoked ${when(t.revoked_at)}`}
                    </span>
                  </span>
                  {!t.revoked_at && (
                    <button type="button" className="btn btn-sm" disabled={busy} onClick={() => revoke(t.id)}>
                      Revoke
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )
        )}
        {phone === false && (
          <div className={f.actions}>
            <button type="button" className="btn btn-sm" disabled={busy} onClick={create}>
              Create token
            </button>
            <span className="faint" style={{ fontSize: "var(--t-xs)" }}>To paste in the add-on&rsquo;s Options yourself.</span>
          </div>
        )}
      </Disclosure>

      {phone === false && (
        <div id="install">
          <Disclosure icon={<IconDownload size={18} />} title="Install the add-on" summary={folds.install.summary} open={folds.install.open}>
            <ol className={f.bullets}>
              <li>
                <a href="/api/extension-package" download>Download the add-on</a> and unzip it. Keep the talos-chrome-add-on folder somewhere it
                won&rsquo;t be deleted: Chrome runs it from there.
              </li>
              <li>In Chrome, type <code>chrome://extensions</code> in the address bar and press Enter.</li>
              <li>Turn on <strong>Developer mode</strong> (top right).</li>
              <li>Click <strong>Load unpacked</strong> and choose the unzipped folder (the one with manifest.json inside).</li>
              <li>Come back to this page, reload it, and click <strong>Connect</strong>.</li>
              <li>To update it later, download it again, replace the folder&rsquo;s files, and click the reload arrow on its card in <code>chrome://extensions</code>.</li>
            </ol>
            <p className="faint" style={{ fontSize: "var(--t-xs)", margin: 0 }}>
              Pin it with the puzzle-piece icon in Chrome&rsquo;s toolbar so it&rsquo;s one click away.
            </p>
          </Disclosure>
        </div>
      )}
    </main>
  );
}
