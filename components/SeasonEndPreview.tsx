"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { AdvancedSettingsHeader } from "./AdvancedSettingsHeader";
import { Sheet } from "./FormSheet";
import { LoadFailed } from "./LoadFailed";
import { SeasonRecap } from "./SeasonRecap";
import { PageSkeleton } from "./Skeleton";
import { addDays, fmtFullDay, logicalToday } from "@/lib/date";
import { previewRecapActions } from "@/lib/seasonEnd/previewRecapActions";
import { useSeasons, type Season } from "@/lib/seasonsData";
import { useIsOwner } from "@/lib/useIsOwner";

/**
 * Settings > Talos > Simulate end of season, the owner's only: walk the real recap for one of
 * their seasons as if it had just ended, and preview or test-send its email. Nothing is written:
 * no review, no new season, no date change and no "seen" stamp (previewRecapActions); each choice
 * says what it would have done. Seasons are only read, so this works before the season_endings
 * migration is applied. Anyone else is sent home.
 */
export function SeasonEndPreview() {
  const router = useRouter();
  const owner = useIsOwner();
  const { rows, failed, reload } = useSeasons();
  const [pick, setPick] = useState<string | null>(null);
  const [walking, setWalking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<"" | "Loading…" | "Sending…">("");
  const [email, setEmail] = useState<{ subject: string; html: string } | null>(null);

  useEffect(() => {
    if (owner === false) router.replace("/");
  }, [owner, router]);

  const actions = useMemo(() => previewRecapActions((text) => {
    setWalking(false);
    setNotice(text);
  }), []);

  if (!owner) return <PageSkeleton />;
  if (!rows) {
    return (
      <main className="screen">
        <AdvancedSettingsHeader title="Simulate end of season" />
        {failed ? <LoadFailed message="Couldn’t load your seasons." onRetry={reload} /> : <p className="faint">Loading…</p>}
      </main>
    );
  }

  const chosen = rows.find((s) => s.id === pick) ?? rows[0];
  // As if it had just ended: on its end date if it has one, else yesterday.
  const asEnded: Season | null = chosen ? { ...chosen, endsOn: chosen.endsOn ?? addDays(logicalToday(), -1) } : null;

  const call = async (preview: boolean) => {
    if (!chosen) return;
    setBusy(preview ? "Loading…" : "Sending…");
    setNotice(null);
    const res = await fetch("/api/email/season-end", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ seasonId: chosen.id, preview }),
    }).catch(() => null);
    const out = (await res?.json().catch(() => ({}))) as { error?: string; subject?: string; html?: string } | undefined;
    setBusy("");
    if (!res?.ok) return setNotice(`Couldn't ${preview ? "build the preview" : "send"}: ${out?.error ?? "failed"}`);
    if (preview && out?.html) setEmail({ subject: out.subject ?? "", html: out.html });
    else setNotice("Sent to your account email, marked [Test]. Nothing was recorded.");
  };

  return (
    <main className="screen">
      <AdvancedSettingsHeader title="Simulate end of season" />
      {!chosen || !asEnded ? (
        <div className="card pad">No seasons yet. Start one in Seasons to try this.</div>
      ) : (
        <>
          <div className="card list">
            <label className="row">
              <span className="row-label">Season</span>
              <select className="row-select" value={chosen.id} onChange={(e) => { setPick(e.target.value); setNotice(null); }}>
                {rows.map((s, i) => <option key={s.id} value={s.id}>{s.name}{i === 0 ? " (current)" : ""}</option>)}
              </select>
            </label>
            <button type="button" className="row" onClick={() => { setNotice(null); setWalking(true); }}>
              <span className="row-label">Walk the recap</span>
            </button>
            <button type="button" className="row" onClick={() => void call(true)} disabled={!!busy}>
              <span className="row-label">Preview the email</span>
              <span className="row-value">{busy === "Loading…" ? busy : ""}</span>
            </button>
            <button type="button" className="row" onClick={() => void call(false)} disabled={!!busy}>
              <span className="row-label">Send me a test</span>
              <span className="row-value">{busy === "Sending…" ? busy : ""}</span>
            </button>
          </div>
          <p className="faint" style={{ fontSize: "var(--t-xs)", margin: "calc(-1 * var(--s-2)) var(--s-4) 0" }}>
            As if {chosen.name} ended {chosen.endsOn ? `on ${fmtFullDay(chosen.endsOn)}` : "yesterday"}.
            Nothing is saved: the buttons say what they would do.
          </p>
          {notice && <p role="status" className="card pad" style={{ margin: 0, fontSize: "var(--t-sm)" }}>{notice}</p>}
          {walking && (
            <SeasonRecap
              key={chosen.id}
              season={asEnded}
              current={chosen.id === rows[0].id}
              actions={actions}
              back="/settings/season-end"
              backWhat="go back to Home"
              forceEnded
            />
          )}
          {email && (
            <Sheet title="Email preview" onClose={() => setEmail(null)}>
              <p className="faint" style={{ fontSize: "var(--t-sm)", margin: "0 0 var(--s-2)" }}>{email.subject}</p>
              <iframe title="End of season email preview" sandbox="" srcDoc={email.html} className="email-preview" />
            </Sheet>
          )}
        </>
      )}
    </main>
  );
}
