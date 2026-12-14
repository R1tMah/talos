"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { BackupRow } from "@/components/BackupRow";
import { ApplicationsImport } from "@/components/ApplicationsImport";
import { FeatureSwitches } from "@/components/FeatureSwitches";
import { FeedbackRows } from "@/components/FeedbackRows";
import { FormSheet, Sheet } from "@/components/FormSheet";
import { IconChevron } from "@/components/Icons";
import { MockModelSettings } from "@/components/MockModelSettings";
import { DesktopSetupSuggestion } from "@/components/onboarding/DesktopSetupSuggestion";
import { PageSkeleton } from "@/components/Skeleton";
import { TargetsCalculatorSheet } from "@/components/TargetsCalculatorSheet";
import { ScreenHeader, Segmented } from "@/components/ui";
import { useArchivedTabs } from "@/lib/archivedTabs";
import { accountFromClaims, type AccountInfo } from "@/lib/account/accountFromClaims";
import { fmtNum } from "@/lib/date";
import { DAYS, hourLabel } from "@/lib/email/weekly";
import { shownUnlessOff } from "@/lib/features/shownUnlessOff";
import { useFeatures } from "@/lib/features/useFeatures";
import { useAiOff } from "@/lib/ai/useAiOff";
import { FLAGS } from "@/lib/flags";
import { buildAppContext } from "@/lib/buildAppContext";
import { buildReviewPacket } from "@/lib/reviewPacket";
import { copyPromise } from "@/lib/copyPromise";
import { settingsApi, useSettings, type SettingsResult } from "@/lib/settingsData";
import { targetsProblem } from "@/lib/targetsProblem";
import { useIsOwner } from "@/lib/useIsOwner";
import { visibleTabSections } from "@/lib/visibleTabSections";
import { createClient } from "@/utils/supabase/client";

type Edit = "targets" | "calculator" | "rest" | "context" | "confidence" | "timezone" | "plans" | "chess" | null;
type Theme = "system" | "dark" | "light";

function Row({ label, value, onClick, href }: { label: string; value?: string; onClick?: () => void; href?: string }) {
  const inner = (
    <>
      <span className="row-label">{label}</span>
      {value && <span className="row-value num">{value}</span>}
      <IconChevron />
    </>
  );
  return href ? (
    <Link href={href} className="row">
      {inner}
    </Link>
  ) : (
    <button type="button" className="row" onClick={onClick}>
      {inner}
    </button>
  );
}

const isInt = (v: unknown, min: number, max: number) => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

/** A settings section with several rows, folded into an accordion (closed until tapped). */
function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="card list archived-acc">
      <summary>
        <span className="label">{title}</span>
        <IconChevron />
      </summary>
      {children}
    </details>
  );
}

/** The weekly email's row value ("Sun · 1 PM", "Off" or "Failed"); null while loading. */
function useWeeklyEmailOn() {
  const [on, setOn] = useState<string | null>(null);
  useEffect(() => {
    createClient().from("weekly_email").select("enabled, send_day, send_hour").eq("id", 1).maybeSingle()
      .then(({ data }) => setOn(!data ? "Failed" : data.enabled ? `${DAYS[data.send_day].slice(0, 3)} · ${hourLabel(data.send_hour)}` : "Off"));
  }, []);
  return on;
}

export default function SettingsPage() {
  const { data, failed, reload } = useSettings();
  const [edit, setEdit] = useState<Edit>(null);
  const [notice, setNotice] = useState<{ text: string; ok: boolean } | null>(null);
  const [copy, setCopy] = useState<"" | "Copying…" | "Copied" | "Failed">("");
  const [contextCopy, setContextCopy] = useState<"" | "Copying…" | "Copied" | "Failed">("");
  const [importing, setImporting] = useState(false);
  const [theme, setTheme] = useState<Theme>("dark");
  const [account, setAccount] = useState<AccountInfo | null>(null);
  const { archived, failed: archivedFailed } = useArchivedTabs();
  const weeklyOn = useWeeklyEmailOn();
  const features = useFeatures();
  const owner = useIsOwner();
  const aiOff = useAiOff() === true;
  // The tabs Settings > Tabs lists for this user: not the owner's own, which are always archived for anyone else.
  const pickable = visibleTabSections(owner).flatMap((s) => s.keys);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("talos.theme");
      setTheme(saved === "light" || saved === "dark" || saved === "system" ? saved : "dark");
    } catch {}
    const auth = createClient().auth;
    if (auth?.getClaims) {
      auth.getClaims()
        .then(({ data }) => setAccount(accountFromClaims((data?.claims as Record<string, unknown> | undefined) ?? null)))
        .catch(() => {});
    }
  }, []);

  // Theme is a per-device preference, so it stays in this browser.
  const applyTheme = (t: Theme) => {
    setTheme(t);
    const root = document.documentElement;
    if (t === "system") delete root.dataset.theme;
    else root.dataset.theme = t;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      const light = t === "light" || (t === "system" && window.matchMedia?.("(prefers-color-scheme: light)").matches);
      meta.setAttribute("content", light ? "#f5f6f8" : "#3d1a78");
    }
    try {
      localStorage.setItem("talos.theme", t);
    } catch {}
  };

  /** Runs a settings write, closes the sheet, and reports the outcome in plain words. */
  const run = async (write: Promise<SettingsResult>, ok: string) => {
    setEdit(null);
    setNotice(null);
    const r = await write;
    if (r.status === "saved") setNotice({ text: ok, ok: true });
    else if (r.status === "invalid") setNotice({ text: r.detail, ok: false });
    else if (r.status !== "unchanged") setNotice({ text: "Failed", ok: false });
    await reload();
  };

  const runCopy = async (
    build: () => Promise<string>,
    set: (v: "" | "Copying…" | "Copied" | "Failed") => void,
  ) => {
    set("Copying…");
    try {
      await copyPromise(build());
      set("Copied");
    } catch {
      set("Failed");
    }
    setTimeout(() => set(""), 2000);
  };

  const exportPacket = () => runCopy(buildReviewPacket, setCopy);
  const copyAppContext = () => runCopy(buildAppContext, setContextCopy);

  if (!data) {
    return failed ? (
      <main className="screen">
        <ScreenHeader title="SETTINGS" brand />
        <p role="alert" className="muted">
          Failed.{" "}
          <button type="button" className="btn btn-sm" onClick={reload}>
            Retry
          </button>
        </p>
      </main>
    ) : (
      <PageSkeleton />
    );
  }

  return (
    <main className="screen">
      <ScreenHeader title="SETTINGS" brand />

      <DesktopSetupSuggestion />

      {notice && (
        <p role={notice.ok ? "status" : "alert"} style={{ color: notice.ok ? "var(--text-2)" : "var(--danger)", fontSize: "var(--t-sm)", margin: 0 }}>
          {notice.text}
        </p>
      )}

      <span className="label group-title">Account</span>
      <div className="card list">
        <Link href="/settings/account" className="row" style={{ padding: "var(--s-3) var(--s-4)" }}>
          <span className="row-label" style={{ display: "grid", gap: "2px", minWidth: 0 }}>
            <span>Your account</span>
            {account?.email && (
              <span className="cell-sub" style={{ whiteSpace: "normal", overflowWrap: "anywhere" }}>
                {account.email}
              </span>
            )}
          </span>
          <IconChevron />
        </Link>
      </div>

      <FeedbackRows />

      <Group title="Targets">
        <Row label="Calories" value={`${fmtNum(data.targets.calories)} kcal`} onClick={() => setEdit("targets")} />
        <Row label="Protein" value={`${data.targets.protein} g`} onClick={() => setEdit("targets")} />
        <Row label="Work out maintenance" onClick={() => setEdit("calculator")} />
      </Group>

      {FLAGS.workout && (
        <>
          <Group title="Workout">
            <Row label="Rest time" value={`${data.restSeconds} s`} onClick={() => setEdit("rest")} />
            <Row label="Plans" value={data.plans.map((p) => p.name).join(", ")} onClick={() => setEdit("plans")} />
          </Group>
        </>
      )}

      <Group title="Logging">
        <Row label="Saved meals" value={String(data.savedMeals)} href="/tabs/nutrition?view=meals" />
        <Row label="Context blurb" value={data.contextBlurb ? `${data.contextBlurb.length} chars` : "Empty"} onClick={() => setEdit("context")} />
      </Group>

      <span className="label group-title">Tabs</span>
      <div className="card list">
        <Row label="Shown and archived" value={archived ? `${pickable.filter((k) => !archived.has(k)).length} shown · ${pickable.filter((k) => archived.has(k)).length} archived` : archivedFailed ? "Failed" : undefined} href="/settings/tabs" />
      </div>

      <span className="label group-title">Features</span>
      <div className="card list">
        <FeatureSwitches />
        <Row label="Chess.com username" value={data.chessUsername || "Off"} onClick={() => setEdit("chess")} />
      </div>

      <span className="label group-title">Talos</span>
      <div className="card list">
        {FLAGS.onboarding && <Row label="Setup checklist" href="/settings/setup" />}
        {owner && <Row label="About Talos" href="/settings/about" />}
        {owner && (
          <button type="button" className="row" onClick={copyAppContext}>
            <span className="row-label">Copy app context</span>
            <span className="row-value" style={{ color: contextCopy === "Failed" ? "var(--danger)" : contextCopy ? "var(--accent)" : undefined }}>
              {contextCopy || "General + Technical"}
            </span>
          </button>
        )}
        <Row label="Home cards" href="/settings/cards" />
        {owner && <Row label="Talos Improvements" href="/settings/talos" />}
        {shownUnlessOff(features, "custom_tools") && <Row label="Custom tools" href="/settings/custom-tools" />}
        {owner && <Row label="Errors" href="/settings/errors" />}
        {owner && <Row label="Users" href="/settings/users" />}
        {owner && <Row label="Beta candidates" href="/settings/beta-candidates" />}
        {FLAGS.onboarding && owner && <Row label="Invites" href="/settings/invites" />}
        {FLAGS.onboarding && owner && <Row label="Preview onboarding" href="/onboarding/preview" />}
      </div>

      <span className="label group-title">End of day</span>
      <div className="card list">
        <Row label="EOD button from" value={hourLabel(data.eodFromHour)} href="/settings/eod" />
        <Row label="EOD questions" href="/settings/eod" />
      </div>

      <span className="label group-title">Applications</span>
      <div className="card list">
        {!aiOff && shownUnlessOff(features, "google") && <Row label="Inbox updates" href="/settings/inbox" />}
        <Row label="Resumes" href="/settings/resumes" />
        <Row label="Extension" href="/settings/extension" />
      </div>

      {owner && <MockModelSettings />}

      <span className="label group-title">Notifications</span>
      <div className="card list">
        <Row label="Push notifications" href="/settings/notifications" />
      </div>

      <span className="label group-title">Weekly email</span>
      <div className="card list">
        <Row label="Weekly digest" value={weeklyOn ?? undefined} href="/settings/weekly-email" />
      </div>

      <span className="label group-title">Appearance</span>
      <div className="card pad" style={{ padding: "var(--s-2)" }}>
        <Segmented
          options={[
            { value: "dark", label: "Dark" },
            { value: "light", label: "Light" },
            { value: "system", label: "System" },
          ]}
          value={theme}
          onChange={applyTheme}
        />
      </div>

      <Group title="Data">
        <Row label="Export tabs" value="Markdown" href="/settings/export" />
        <button type="button" className="row" onClick={exportPacket}>
          <span className="row-label">Export review packet</span>
          <span className="row-value" style={{ color: copy === "Failed" ? "var(--danger)" : copy ? "var(--accent)" : undefined }}>
            {copy || "Copy markdown"}
          </span>
        </button>
        <BackupRow />
        <button type="button" className="row" onClick={() => setImporting(true)}>
          <span className="row-label">Import applications</span>
          <span className="row-value">CSV</span>
        </button>
      </Group>
      {importing && <ApplicationsImport onClose={() => setImporting(false)} />}

      <Group title="Advanced">
        <Row label="Auto-save confidence" value={data.confidence.toFixed(2)} onClick={() => setEdit("confidence")} />
        <Row label="Timezone" value={data.timezone} onClick={() => setEdit("timezone")} />
        <Row label="Chat history" href="/settings/chat-history" />
        <Row label="API usage" href="/settings/api-usage" />
        {!owner && <Row label="About Talos" href="/settings/about" />}
      </Group>

      {edit === "targets" && (
        <FormSheet
          title="Targets"
          confirm
          fields={[
            { name: "calories", label: "Calories", type: "number" },
            { name: "protein", label: "Protein (g)", type: "number" },
          ]}
          initial={data.targets}
          validate={(v) => targetsProblem(v.calories as number, v.protein as number)}
          onClose={() => setEdit(null)}
          onSubmit={(v) =>
            run(settingsApi.setTargets(v.calories as number, v.protein as number), "Targets saved. They apply from today; past days keep theirs.")
          }
        />
      )}
      {edit === "calculator" && (
        <TargetsCalculatorSheet
          initial={data.targets}
          onClose={() => setEdit(null)}
          onSave={(calories, protein) => run(settingsApi.setTargets(calories, protein), "Targets saved. They apply from today; past days keep theirs.")}
        />
      )}
      {edit === "rest" && (
        <FormSheet
          title="Rest time"
          confirm
          fields={[{ name: "rest", label: "Seconds", type: "number", full: true }]}
          initial={{ rest: data.restSeconds }}
          validate={(v) => (!isInt(v.rest, 10, 900) ? "Rest must be 10 to 900 seconds." : null)}
          onClose={() => setEdit(null)}
          onSubmit={(v) => run(settingsApi.update({ rest_seconds: v.rest as number }), "Rest time saved.")}
        />
      )}
      {edit === "context" && (
        <FormSheet
          title="Context blurb"
          confirm
          fields={[{ name: "context", label: "Included in the review packet", type: "textarea", trim: false }]}
          initial={{ context: data.contextBlurb }}
          onClose={() => setEdit(null)}
          onSubmit={(v) => run(settingsApi.update({ context_blurb: String(v.context ?? "") }), "Context saved.")}
        />
      )}
      {edit === "confidence" && (
        <FormSheet
          title="Auto-save confidence"
          confirm
          fields={[{ name: "confidence", label: "0.50 to 0.99. Below it, chat asks before saving.", type: "number", full: true }]}
          initial={{ confidence: data.confidence }}
          validate={(v) =>
            typeof v.confidence !== "number" || v.confidence < 0.5 || v.confidence > 0.99 ? "Use a number from 0.50 to 0.99." : null
          }
          onClose={() => setEdit(null)}
          onSubmit={(v) => run(settingsApi.update({ confidence_threshold: v.confidence as number }), "Confidence saved.")}
        />
      )}
      {edit === "timezone" && (
        <FormSheet
          title="Timezone"
          confirm
          fields={[{ name: "timezone", label: "IANA name, e.g. America/New_York", full: true }]}
          initial={{ timezone: data.timezone }}
          validate={(v) => (!String(v.timezone ?? "").trim() ? "Timezone is required." : null)}
          onClose={() => setEdit(null)}
          onSubmit={(v) => run(settingsApi.update({ timezone: String(v.timezone).trim() }), "Timezone saved.")}
        />
      )}
      {edit === "chess" && (
        <FormSheet
          title="Chess.com username"
          confirm
          fields={[{ name: "chess", label: "Your games show on the Chess tab. Empty turns chess off.", full: true }]}
          initial={{ chess: data.chessUsername }}
          validate={(v) => {
            const u = String(v.chess ?? "").trim();
            return u && !/^[A-Za-z0-9_-]{3,25}$/.test(u) ? "A chess.com username is 3 to 25 letters, digits, _ or -." : null;
          }}
          onClose={() => setEdit(null)}
          onSubmit={(v) => run(settingsApi.update({ chess_username: String(v.chess ?? "").trim() }), "Chess username saved.")}
        />
      )}
      {edit === "plans" && (
        <Sheet title="Plans" onClose={() => setEdit(null)}>
          <div className="card list">
            {data.plans.map((p) => (
              <div key={p.name} className="row" style={{ flexDirection: "column", alignItems: "flex-start", padding: "var(--s-3) var(--s-4)" }}>
                <span className="row-label">{p.name}</span>
                <span className="cell-sub" style={{ whiteSpace: "normal" }}>
                  {p.exercises.join(", ") || "No exercises"}
                </span>
              </div>
            ))}
          </div>
        </Sheet>
      )}
    </main>
  );
}
