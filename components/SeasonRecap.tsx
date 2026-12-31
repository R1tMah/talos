"use client";

import { useEffect, useMemo, useState } from "react";
import { FullScreenEditor } from "./Editor";
import styles from "./SeasonRecap.module.css";
import { FormSheet } from "./FormSheet";
import { IconX } from "./Icons";
import { LockedNotice } from "./LockedNotice";
import { logicalToday } from "@/lib/date";
import { fmtDate } from "@/lib/fmtDate";
import { useIsTextLocked } from "@/lib/privateJournals/useIsTextLocked";
import { useUnlockFirst } from "@/lib/privateJournals/useUnlockFirst";
import { endedLabel } from "@/lib/seasonEnd/endedLabel";
import { loadSeasonFigures, type SeasonFigure } from "@/lib/seasonEnd/loadSeasonFigures";
import type { SeasonRecapActions } from "@/lib/seasonEnd/SeasonRecapActions";
import { seasonEnded } from "@/lib/seasonEnd/seasonEnded";
import { REVIEW_LABEL } from "@/lib/seasonReviewLabel";
import { seasonProblem, seasonRange, seasonSpan } from "@/lib/seasons";
import type { Season } from "@/lib/seasonsData";
import { createClient } from "@/utils/supabase/client";

type Step = "title" | "plan" | "updates" | "figures" | "next";

/**
 * The end-of-season recap: a full-screen moment stepped through one card at a time. The season's
 * name and dates, the plan exactly as written, the dated updates verbatim, plain figures from the
 * trackers, then a choice. A mirror, not a verdict: nothing here reads, scores or sums up the
 * user's words, and the figures are counts and start → end values only. Season text shows only
 * here on the device, decrypted by loadSeasons; a locked device shows the locked notice instead.
 *
 * `current`: the season is the current one, so the choices include starting the next season and
 * extending it, and any choice marks the recap seen. A past season only offers a review.
 * `back` is where Not now goes, and `backWhat` says it for the owner's simulation.
 */
export function SeasonRecap({ season, current, actions, back, backWhat, forceEnded = false }: {
  season: Season;
  current: boolean;
  actions: SeasonRecapActions;
  back: string;
  backWhat: string;
  /** The owner's simulation: treat the current season as ended whatever today is. */
  forceEnded?: boolean;
}) {
  const today = logicalToday();
  const ended = current && (forceEnded || seasonEnded(season.endsOn, today));
  const isLocked = useIsTextLocked();
  const unlockFirst = useUnlockFirst();
  const updates = season.notes.filter((n) => n.label !== REVIEW_LABEL);
  const [figures, setFigures] = useState<{ figures: SeasonFigure[]; failed: boolean } | null>(null);
  const [at, setAt] = useState(0);
  const [review, setReview] = useState<string | null>(null);
  const [reviewError, setReviewError] = useState(false);
  const [extending, setExtending] = useState(false);
  const [extendError, setExtendError] = useState(false);
  const [busy, setBusy] = useState(false);

  // The season's days: its saved dates, else its first or last dated update; never past today.
  const span = useMemo(() => {
    const s = seasonSpan(season, season.notes.map((n) => n.date).filter((d): d is string => !!d));
    return s.start && s.end ? { start: s.start, end: s.end < today ? s.end : today } : null;
  }, [season, today]);

  useEffect(() => {
    if (!span || span.start > span.end) return setFigures({ figures: [], failed: false });
    let live = true;
    loadSeasonFigures(createClient(), span.start, span.end)
      .then((f) => live && setFigures(f))
      .catch(() => live && setFigures({ figures: [], failed: true }));
    return () => {
      live = false;
    };
  }, [span]);

  const steps: Step[] = [
    "title",
    "plan",
    ...(updates.length ? (["updates"] as const) : []),
    ...(figures && (figures.figures.length || figures.failed) ? (["figures"] as const) : []),
    "next",
  ];
  const step = steps[Math.min(at, steps.length - 1)];
  const last = at >= steps.length - 1;
  const go = (d: number) => setAt((i) => Math.max(0, Math.min(steps.length - 1, i + d)));

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (review !== null || extending) return;
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  const leave = async (path: string, what: string) => {
    setBusy(true);
    // Only an end date that has passed: stamping a future one would keep its recap from opening when it comes.
    if (ended) await actions.markSeen(season).catch(() => {});
    setBusy(false);
    actions.leave(path, what);
  };

  const finishReview = async () => {
    if (review === null) return;
    if (review.trim() || actions.preview) {
      setBusy(true);
      const ok = await actions.saveReview(season, review);
      setBusy(false);
      if (!ok) return setReviewError(true); // stay in the editor so nothing typed is lost
    }
    setReview(null);
    setReviewError(false);
    await leave("/tabs/long-term", "open Seasons");
  };

  const extend = async (endsOn: string) => {
    setBusy(true);
    const res = await actions.extend(season, endsOn);
    setBusy(false);
    if (res !== "saved") return setExtendError(true);
    setExtending(false);
    await leave("/tabs/long-term", "open Seasons");
  };

  const range = seasonRange(season.startsOn, season.endsOn);
  const planLocked = season.planLocked || isLocked(season) || isLocked(season.plan);

  return (
    <div className={styles.recap} role="dialog" aria-modal aria-label={`Looking back at ${season.name}`}>
      <div className={styles.top}>
        <div className={styles.progress} aria-hidden>
          {steps.map((s, i) => <span key={s} className={i <= at ? styles.on : undefined} />)}
        </div>
        <button type="button" className={styles.close} aria-label="Not now" disabled={busy} onClick={() => void leave(back, backWhat)}>
          <IconX size={20} />
        </button>
      </div>

      <div className={styles.body} key={step}>
        {step === "title" && (
          <div className={styles.title}>
            <span className="label">{ended && season.endsOn ? endedLabel(season.endsOn, today) : "Looking back"}</span>
            <h1>{season.name}</h1>
            {range && <p className={styles.dates}>{range}</p>}
            <p className="muted">Here&apos;s what you wrote, and what you logged along the way.</p>
          </div>
        )}

        {step === "plan" && (
          <section className={styles.card}>
            <h2 className="label">The plan you wrote</h2>
            {planLocked ? (
              <LockedNotice />
            ) : season.plan ? (
              <p className={styles.text}>{season.plan}</p>
            ) : (
              <p className="faint">No plan was written for this season.</p>
            )}
          </section>
        )}

        {step === "updates" && (
          <section className={styles.card}>
            <h2 className="label">Along the way</h2>
            <ol className={styles.timeline}>
              {updates.map((n) => (
                <li key={n.id}>
                  <span className="label num">{[n.date && fmtDate(n.date), n.label].filter(Boolean).join(" · ") || "Undated"}</span>
                  {isLocked(n) || isLocked(n.body) ? <LockedNotice /> : <p className={styles.text}>{n.body}</p>}
                </li>
              ))}
            </ol>
          </section>
        )}

        {step === "figures" && figures && (
          <section className={styles.card}>
            <h2 className="label">What you logged</h2>
            {figures.figures.length > 0 && (
              <ul className={styles.figures}>
                {figures.figures.map((f) => <li key={f.key}>{f.text}</li>)}
              </ul>
            )}
            {span && <p className={`faint ${styles.small}`}>{seasonRange(span.start, span.end)}</p>}
            {figures.failed && <p className={`faint ${styles.small}`} role="status">Some trackers couldn&apos;t be read, so they aren&apos;t here.</p>}
          </section>
        )}

        {step === "next" && (
          <section className={`${styles.card} ${styles.next}`}>
            <h2 className="label">What now?</h2>
            <button type="button" className="btn btn-primary btn-block" disabled={busy}
              onClick={() => void unlockFirst(() => { setReviewError(false); setReview(""); })}>
              Write a review
            </button>
            {current && (
              <>
                <button type="button" className="btn btn-block" disabled={busy}
                  onClick={() => void leave(`/tabs/long-term/new?from=seasons&rewrite=${season.id}`, `open the new season form with ${season.name} filled in to rewrite`)}>
                  Start the next season
                </button>
                <button type="button" className="btn btn-block" disabled={busy} onClick={() => { setExtendError(false); setExtending(true); }}>
                  Extend it
                </button>
              </>
            )}
            <button type="button" className="btn btn-ghost btn-block" disabled={busy} onClick={() => void leave(back, backWhat)}>
              {current ? "Not now" : "Close"}
            </button>
            {current && <p className={`faint ${styles.small}`}>{season.name} stays your current season until you start the next one.</p>}
          </section>
        )}
      </div>

      <div className={styles.nav}>
        <button type="button" className="btn btn-ghost" onClick={() => go(-1)} disabled={at === 0}>Back</button>
        {!last && <button type="button" className="btn btn-primary" onClick={() => go(1)}>Next</button>}
      </div>

      {review !== null && (
        <FullScreenEditor
          title={`${season.name}: review`}
          value={review}
          placeholder={`How did ${season.name} go? Leave it empty to skip.`}
          onChange={setReview}
          onDone={() => void finishReview()}
          left={<button type="button" className="btn btn-ghost btn-sm" onClick={() => setReview(null)}>Cancel</button>}
          note={reviewError ? <span role="alert" style={{ color: "var(--danger)" }}>Couldn’t save. Check your connection and try again.</span> : undefined}
        />
      )}

      {extending && (
        <FormSheet
          title={extendError ? "Extend: couldn't save, try again" : `Extend ${season.name}`}
          intro={<p className="muted" style={{ margin: 0 }}>Pick a new last day. A day after today means it hasn&apos;t ended yet.</p>}
          fields={[{ name: "ends", label: "Ends", type: "date" }]}
          initial={{ ends: season.endsOn ?? "" }}
          validate={(v) => (!v.ends ? "Pick a day." : seasonProblem({ starts: season.startsOn ?? "", ends: v.ends }, false))}
          onSubmit={(v) => void extend(String(v.ends))}
          onClose={() => setExtending(false)}
        />
      )}
    </div>
  );
}
