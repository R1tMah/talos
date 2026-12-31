"use client";

import "@/app/onboarding/onboarding.css";
import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { logicalToday } from "@/lib/date";
import { draftFromSeason } from "@/lib/onboarding/draftFromSeason";
import { draftSeason } from "@/lib/onboarding/draftSeason";
import { emptySeasonDraft } from "@/lib/onboarding/emptySeasonDraft";
import { goalPlaceholders } from "@/lib/onboarding/goalPlaceholders";
import { goalsPlan } from "@/lib/onboarding/goalsPlan";
import { MAX_GOALS } from "@/lib/onboarding/maxGoals";
import { planGoals } from "@/lib/onboarding/planGoals";
import { saveSeason } from "@/lib/onboarding/saveSeason";
import type { SeasonDraft } from "@/lib/onboarding/SeasonDraft";
import { useOnboardingActions } from "@/lib/onboarding/useOnboardingActions";
import { dataChanged } from "@/lib/undo";
import { Segmented } from "@/components/ui";
import { GoalNote } from "./GoalNote";
import { SeasonExampleSheet } from "./SeasonExampleSheet";

/**
 * "Define your season.": a name, the dates, and the user's intentions, written to future-you.
 * Free text by default, or as goals (each a box whose first line is the goal and the rest why it
 * matters). Saved into the season's plan exactly as typed, and never sent to a model; nothing
 * here writes, suggests or rewrites any of it. In onboarding a user who already has a season sees
 * it filled in, and Continue edits it rather than adding another. `adds` is for starting a new
 * season beside the ones there: the form opens empty and the first save adds one (a retry after
 * that edits the one it added). Onboarding passes `draft`, so the typing outlives a trip Back to
 * the intro; the standalone page lets the form keep its own. Either way the form looks the same.
 * `intents` picks the goal placeholders.
 */
export function SeasonStep({
  onDone,
  onCancel,
  draft,
  onDraft,
  intents = [],
  submitLabel = "Continue",
  adds = false,
  rewrite,
}: {
  onDone: () => void;
  onCancel?: () => void;
  draft?: SeasonDraft;
  onDraft?: Dispatch<SetStateAction<SeasonDraft>>;
  intents?: string[];
  submitLabel?: string;
  adds?: boolean;
  /** With `adds`: a season's id whose name and plan fill the form, to rewrite as the next season (from the end-of-season recap). Its dates aren't copied: the new one starts today. */
  rewrite?: string;
}) {
  const { store, loadSeasons, seasons } = useOnboardingActions();
  const [own, setOwn] = useState((): SeasonDraft => ({ ...emptySeasonDraft(logicalToday()), ...(adds && { existing: null }) }));
  const d = draft ?? own;
  const setDraft = onDraft ?? setOwn;
  const patch = (p: Partial<SeasonDraft>) => setDraft((x) => ({ ...x, ...p }));
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [canRetrySave, setCanRetrySave] = useState(false);
  const [example, setExample] = useState(false);

  const texts = d.goals.map((g) => g.text);
  const placeholders = goalPlaceholders(intents);

  const switchMode = (next: SeasonDraft["mode"]) => {
    if (next === d.mode) return;
    setError(null);
    if (next === "free") return patch({ mode: next, freeText: goalsPlan(texts, d.opening) });
    const restored = planGoals(d.freeText);
    patch({ mode: next, opening: restored.opening, goals: (restored.goals.length ? restored.goals : [""]).map((text, id) => ({ id, text })) });
  };

  const look = async () => {
    setLoadFailed(false);
    const rows = await loadSeasons();
    if (!rows) return setLoadFailed(true);
    const s = rows[0] ?? null;
    setDraft((x) => (s ? draftFromSeason(s, x) : { ...x, existing: null }));
  };
  // Only the first time: once looked, the draft (and what it says is saved) is the truth.
  useEffect(() => {
    if (d.existing === undefined) look();
    else if (adds && rewrite) {
      void loadSeasons().then((rows) => {
        const s = rows?.find((x) => x.id === rewrite);
        if (s) setDraft((x) => ({ ...draftFromSeason(s, x), existing: null, starts: logicalToday(), ends: "" }));
      });
    }
  }, []);

  const submit = async () => {
    const { existing } = d;
    if (existing === undefined || busy) return;
    const built = draftSeason(d);
    if ("problem" in built) {
      setCanRetrySave(false);
      return setError(built.problem);
    }
    const { season } = built;
    setBusy(true);
    setError(null);
    setCanRetrySave(false);
    let res: Awaited<ReturnType<typeof saveSeason>>;
    try {
      res = await saveSeason(seasons, existing, season);
    } catch {
      setBusy(false);
      setCanRetrySave(true);
      return setError("Couldn't save the season.");
    }
    if (res.status !== "saved") {
      setBusy(false);
      if (res.status === "invalid") return setError("Check the name and the dates.");
      setCanRetrySave(true);
      return setError("Couldn't save the season.");
    }
    // So a second Continue (the step's save failed, say) edits this one too.
    patch({
      existing: { id: res.id, position: existing?.position ?? 0, name: season.name, plan: season.plan, startsOn: season.starts, endsOn: season.ends, notes: existing?.notes ?? [] },
    });
    if (typeof window !== "undefined") dataChanged();
    if (res.added) await store.logEvent("season_created", { goals: built.goals });
    await store.logEvent("season_written", built.written);
    setBusy(false);
    onDone();
  };

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    void submit();
  };

  return (
    <form className="ob-season" onSubmit={save}>
      <h1 className="ob-season-title">
        Define your <em>season.</em>
      </h1>
      <p className="ob-season-lede">Give this chapter a name and write down what matters to you.</p>
      <label className="field">
        <span className="ob-season-label">Season name</span>
        <input className="input" placeholder="Name your season" value={d.name} onChange={(e) => patch({ name: e.target.value })} />
      </label>
      <div className="ob-season-dates">
        <label className="field">
          <span className="ob-season-label">Start date</span>
          <input className="input" type="date" value={d.starts} onChange={(e) => patch({ starts: e.target.value })} />
        </label>
        <label className="field">
          <span className="ob-season-label">End date</span>
          <input className="input" type="date" min={d.starts || undefined} value={d.ends} onChange={(e) => patch({ ends: e.target.value })} />
        </label>
      </div>

      <div className="field">
        <div className="ob-season-label-row">
          {d.mode === "free" ? (
            <label className="ob-season-label" htmlFor="ob-intentions">
              Your intentions
            </label>
          ) : (
            <span className="ob-season-label">Your intentions</span>
          )}
          <span className="ob-season-optional">Optional</span>
        </div>
        <div className="ob-season-writing-controls">
          <Segmented
            value={d.mode}
            onChange={switchMode}
            options={[
              { value: "free", label: "Free text" },
              { value: "goals", label: "Goals" },
            ]}
          />
          <button type="button" className="btn" onClick={() => setExample(true)}>
            See an example
          </button>
        </div>
        {d.mode === "free" ? (
          <textarea
            id="ob-intentions"
            className="input ob-season-text"
            rows={7}
            placeholder="What do you want this chapter of your life to look like?"
            value={d.freeText}
            onChange={(e) => patch({ freeText: e.target.value })}
          />
        ) : (
          <div className="ob-season-goals">
            <textarea
              className="input"
              rows={3}
              aria-label="Opening note"
              placeholder="What's this season about? Talk to future-you."
              value={d.opening}
              onChange={(e) => patch({ opening: e.target.value })}
            />
            {d.goals.map((g, i) => (
              <GoalNote
                key={g.id}
                n={i + 1}
                value={g.text}
                placeholder={placeholders[i]}
                onChange={(text) => setDraft((x) => ({ ...x, goals: x.goals.map((y) => (y.id === g.id ? { ...y, text } : y)) }))}
                onRemove={d.goals.length > 1 ? () => setDraft((x) => ({ ...x, goals: x.goals.filter((y) => y.id !== g.id) })) : undefined}
              />
            ))}
            {d.goals.length < MAX_GOALS && (
              <button
                type="button"
                className="ob-link ob-season-add"
                onClick={() => setDraft((x) => (x.goals.length >= MAX_GOALS ? x : { ...x, goals: [...x.goals, { id: Math.max(-1, ...x.goals.map((y) => y.id)) + 1, text: "" }] }))}
              >
                + Add goal
              </button>
            )}
          </div>
        )}
      </div>

      {example && <SeasonExampleSheet onClose={() => setExample(false)} />}

      {loadFailed && (
        <p className="ob-error" role="alert">
          Couldn&rsquo;t check for a saved season.{" "}
          <button type="button" className="ob-link" onClick={look}>
            Try again
          </button>
        </p>
      )}
      {error && (
        <p className="ob-error" role="alert">
          {error}
          {canRetrySave && (
            <>
              {" "}
              <button type="button" className="ob-link" onClick={submit}>
                Try again
              </button>
            </>
          )}
        </p>
      )}
      <div className="ob-season-actions">
        <button type="submit" className="btn btn-primary btn-block" disabled={busy || d.existing === undefined}>
          {busy ? "Saving…" : submitLabel}
        </button>
        {onCancel && (
          <button type="button" className="btn btn-ghost btn-block" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
