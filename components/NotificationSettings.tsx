"use client";

// Settings > Notifications: turn push on for this device (permission, subscribe, save), send
// a test, turn it off, and the three kinds with their times. The tick that sends them is
// lib/push/runTick.ts.

import { useCallback, useEffect, useState } from "react";
import { deviceState, type DeviceState } from "@/lib/push/deviceState";
import { urlBase64ToUint8Array } from "@/lib/push/urlBase64ToUint8Array";
import { createClient } from "@/utils/supabase/client";
import { LoadFailed } from "./LoadFailed";

interface Cfg {
  overdue_on: boolean;
  digest_on: boolean;
  chess_on: boolean;
  repeat_hours: number;
  quiet_start: string;
  quiet_end: string;
  digest_at: string;
}

const REPEATS = [1, 2, 3, 4, 6, 8, 12, 24];
const TIMES = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);
const timeLabel = (hm: string) => {
  const h = Number(hm.slice(0, 2));
  return `${h % 12 || 12}:${hm.slice(3)} ${h < 12 ? "AM" : "PM"}`;
};

const STATE_TEXT: Record<DeviceState, string> = {
  on: "On",
  off: "Off",
  blocked: "Blocked",
  unsupported: "Not supported",
  install: "Add to Home Screen first",
};

const KINDS = [
  { key: "overdue_on", label: "Overdue reminders", hint: "Repeats while a reminder stays overdue." },
  { key: "digest_on", label: "Daily to-apply digest", hint: "Jobs you haven't applied to yet. Nothing when there are none." },
  { key: "chess_on", label: "Finished chess games", hint: "Each chess.com game, with a tap to add a note." },
] as const;

async function readDevice(): Promise<{ state: DeviceState; sub: PushSubscription | null }> {
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  let sub: PushSubscription | null = null;
  if (supported) {
    const reg = await navigator.serviceWorker.getRegistration("/");
    sub = (await reg?.pushManager.getSubscription()) ?? null;
  }
  const permission = "Notification" in window ? Notification.permission : null;
  return { state: deviceState({ ios, standalone, supported, permission, subscribed: !!sub }), sub };
}

const call = async (path: string, method: string, body?: object) => {
  const res = await fetch(path, { method, headers: { "Content-Type": "application/json" }, body: body && JSON.stringify(body) }).catch(() => null);
  const out = ((await res?.json().catch(() => ({}))) ?? {}) as { error?: string; publicKey?: string };
  return { ok: !!res?.ok, out };
};

export function NotificationSettings() {
  const [cfg, setCfg] = useState<Cfg | null>(null);
  const [tz, setTz] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [device, setDevice] = useState<{ state: DeviceState; sub: PushSubscription | null } | null>(null);
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState<{ text: string; ok: boolean } | null>(null);

  const load = useCallback(async () => {
    const db = createClient();
    const [p, s] = await Promise.all([db.from("push_settings").select("*").eq("id", 1).maybeSingle(), db.from("settings").select("timezone").eq("id", 1).maybeSingle()]);
    setFailed(!p.data || !!p.error);
    if (p.data) setCfg(p.data);
    setTz(s.data?.timezone ?? null);
  }, []);
  useEffect(() => {
    load();
    readDevice().then(setDevice, () => setDevice({ state: "unsupported", sub: null }));
  }, [load]);

  const save = async (change: Partial<Cfg>) => {
    if (!cfg) return;
    const next = { ...cfg, ...change };
    setCfg(next);
    const { overdue_on, digest_on, chess_on, repeat_hours, quiet_start, quiet_end, digest_at } = next;
    const { error } = await createClient().from("push_settings")
      .update({ overdue_on, digest_on, chess_on, repeat_hours, quiet_start, quiet_end, digest_at, updated_at: new Date().toISOString() })
      .eq("id", 1);
    if (error) {
      setNotice({ text: "Failed to save.", ok: false });
      load();
    }
  };

  // Called straight from the tap: iOS only shows the permission prompt for a user gesture.
  const enable = async () => {
    setBusy("Enabling…");
    setNotice(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setDevice(await readDevice());
        return;
      }
      const key = await call("/api/push/subscription", "GET");
      if (!key.ok || !key.out.publicKey) throw new Error(key.out.error ?? "couldn't get the server's key");
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(key.out.publicKey) }));
      const saved = await call("/api/push/subscription", "POST", sub.toJSON());
      if (!saved.ok) throw new Error(saved.out.error ?? "couldn't save");
      setDevice(await readDevice());
      setNotice({ text: "On for this device.", ok: true });
    } catch (e) {
      setNotice({ text: `Couldn't enable: ${(e as Error).message ?? e}`, ok: false });
    } finally {
      setBusy("");
    }
  };

  const test = async () => {
    if (!device?.sub) return;
    setBusy("Sending…");
    setNotice(null);
    const { ok, out } = await call("/api/push/test", "POST", { endpoint: device.sub.endpoint });
    setBusy("");
    setNotice(ok ? { text: "Sent. It should arrive in a few seconds.", ok: true } : { text: `Couldn't send: ${out.error ?? "failed"}`, ok: false });
  };

  const turnOff = async () => {
    if (!device?.sub) return;
    setBusy("Turning off…");
    setNotice(null);
    const { endpoint } = device.sub;
    const { ok } = await call("/api/push/subscription", "DELETE", { endpoint });
    await device.sub.unsubscribe().catch(() => false);
    setDevice(await readDevice());
    setBusy("");
    setNotice(ok ? { text: "Off for this device.", ok: true } : { text: "Turned off here, but the server copy couldn't be removed. It goes the next time a send fails.", ok: false });
  };

  const state = device?.state;
  const dim = (on: boolean) => (on ? undefined : { color: "var(--text-3)" });
  const hint = { fontSize: "var(--t-xs)", margin: "calc(-1 * var(--s-2)) var(--s-4) 0" };

  return (
    <>
      <span className="label group-title">This device</span>
      <div className="card list">
        <div className="row">
          <span className="row-label">Notifications</span>
          <span className="row-value" style={state === "blocked" ? { color: "var(--danger)" } : undefined}>{state ? STATE_TEXT[state] : "…"}</span>
        </div>
        {state === "off" && (
          <button type="button" className="row" onClick={enable} disabled={!!busy}>
            <span className="row-label">Enable on this device</span>
            <span className="row-value" style={{ color: "var(--accent)" }}>{busy || ""}</span>
          </button>
        )}
        {state === "on" && (
          <>
            <button type="button" className="row" onClick={test} disabled={!!busy}>
              <span className="row-label">Send a test</span>
              <span className="row-value">{busy === "Sending…" ? busy : ""}</span>
            </button>
            <button type="button" className="row" onClick={turnOff} disabled={!!busy}>
              <span className="row-label" style={{ color: "var(--danger)" }}>Turn off on this device</span>
              <span className="row-value">{busy === "Turning off…" ? busy : ""}</span>
            </button>
          </>
        )}
      </div>
      <p className="faint" style={hint}>
        {state === "install" && "On iPhone, notifications only work in TALOS opened from the Home Screen. In Safari, tap Share, then Add to Home Screen, and open TALOS from there."}
        {state === "blocked" && "Notifications are blocked for TALOS. On iPhone: Settings > Notifications > TALOS > Allow Notifications. In Chrome: the site settings icon left of the address > Notifications > Allow. Then come back here."}
        {state === "unsupported" && "This browser can't receive push notifications."}
        {(state === "on" || state === "off") && "Each device is turned on separately."}
      </p>
      {notice && (
        <p role={notice.ok ? "status" : "alert"} style={{ color: notice.ok ? "var(--text-2)" : "var(--danger)", fontSize: "var(--t-sm)", margin: "0 var(--s-4)" }}>
          {notice.text}
        </p>
      )}

      {!cfg ? (
        failed ? <LoadFailed onRetry={load} /> : <p className="faint">Loading…</p>
      ) : (
        <>
          <span className="label group-title">What to send</span>
          <div className="card list">
            {KINDS.map((k) => (
              <div key={k.key} className="row">
                <span className="row-label">
                  {k.label}
                  <span className="faint" style={{ display: "block", fontSize: "var(--t-xs)" }}>{k.hint}</span>
                </span>
                <button type="button" role="switch" className="switch" aria-checked={cfg[k.key]} aria-label={k.label} onClick={() => save({ [k.key]: !cfg[k.key] })} />
              </div>
            ))}
          </div>

          <span className="label group-title">When</span>
          <div className="card list">
            <label className="row">
              <span className="row-label" style={dim(cfg.overdue_on)}>Repeat overdue every</span>
              <select className="row-select" value={cfg.repeat_hours} disabled={!cfg.overdue_on} onChange={(e) => save({ repeat_hours: Number(e.target.value) })}>
                {REPEATS.map((h) => <option key={h} value={h}>{h === 1 ? "1 hour" : `${h} hours`}</option>)}
              </select>
            </label>
            <label className="row">
              <span className="row-label" style={dim(cfg.digest_on)}>Digest at</span>
              <select className="row-select" value={cfg.digest_at} disabled={!cfg.digest_on} onChange={(e) => save({ digest_at: e.target.value })}>
                {TIMES.map((t) => <option key={t} value={t}>{timeLabel(t)}</option>)}
              </select>
            </label>
            <label className="row">
              <span className="row-label">Quiet from</span>
              <select className="row-select" value={cfg.quiet_start} onChange={(e) => save({ quiet_start: e.target.value })}>
                {TIMES.map((t) => <option key={t} value={t}>{timeLabel(t)}</option>)}
              </select>
            </label>
            <label className="row">
              <span className="row-label">Quiet until</span>
              <select className="row-select" value={cfg.quiet_end} onChange={(e) => save({ quiet_end: e.target.value })}>
                {TIMES.map((t) => <option key={t} value={t}>{timeLabel(t)}</option>)}
              </select>
            </label>
          </div>
          <p className="faint" style={hint}>
            In your timezone{tz ? ` (${tz})` : ""}. Nothing is sent in quiet hours; what came due waits until they end. The same time for both means no quiet hours.
          </p>
        </>
      )}
    </>
  );
}
