"use client";

import { useEffect, useState } from "react";
import { addDays, logicalToday } from "@/lib/date";
import { goalPlaceholders } from "@/lib/onboarding/goalPlaceholders";
import { goalsPlan } from "@/lib/onboarding/goalsPlan";
import { goalsProblem } from "@/lib/onboarding/goalsProblem";
import { MAX_GOALS } from "@/lib/onboarding/maxGoals";
import { onboardingStore } from "@/lib/onboarding/onboardingStore";
import { planGoals } from "@/lib/onboarding/planGoals";
import { saveSeason } from "@/lib/onboarding/saveSeason";
import { seasonWritten } from "@/lib/onboarding/seasonWritten";
import { seasonProblem } from "@/lib/seasons";
import { loadSeasons, type Season } from "@/lib/seasonsData";
import { GoalNote } from "./GoalNote";

const withIds = (texts: string[]) => texts.map((text, id) => ({ id, text }));

/**
 * The season written like a letter to future-you: a name, the day it ends, an optional opening
 * note, and up to seven goals, each a box whose first line is the goal and the rest why it
 * matters. Saved into the season's plan exactly as typed, and never sent to a model. A user who
 * already has a season (they came Back to this step, or reopened it) sees it filled in, and
 * Continue edits it rather than adding another. `intents` (what they said they're here for)
 * picks the goal placeholders.
 */
export function SeasonStep({ onDone, intents = [] }: { onDone: () => void; intents?: string[] }) {
  const today = logicalToday();
  // undefined while looking for a season already saved; null when there's none.
  const [existing, setExisting] = useState<Season | null | undefined>(undefined);
  const [loadFailed, setLoadFailed] = useState(false);
  const [name, setName] = useState("");
  const [ends, setEnds] = useState(() => addDays(today, 90));
  const [opening, setOpening] = useState("");
  // An id each, so removing a goal doesn't hand its height (or focus) to the next one.
  const [goals, setGoals] = useState(() => withIds(["", "", ""]));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const texts = goals.map((g) => g.text);
  const placeholders = goalPlaceholders(intents);

  const look = async () => {
    setLoadFailed(false);
    const rows = await loadSeasons();
    if (!rows) return setLoadFailed(true);
    const s = rows[0] ?? null;
    if (s) {
      setName(s.name);
      setEnds(s.endsOn ?? "");
      const restored = planGoals(s.plan);
      setOpening(restored.opening);
      setGoals(withIds(restored.goals.length ? restored.goals : [""]));
    }
    setExisting(s);
  };
  useEffect(() => {
    look();
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (existing === undefined) return;
    const starts = existing?.startsOn ?? today;
    const problem = seasonProblem({ name, starts, ends });
    if (problem) return setError(problem);
    const goalsWrong = goalsProblem(texts);
    if (goalsWrong) return setError(goalsWrong);
    setBusy(true);
    setError(null);
    // A plan that reads back as what's on screen is kept as it is, so opening a season written
    // another way (by hand, in Long Term) and pressing Continue doesn't reformat it.
    const plan = goalsPlan(texts, opening);
    const was = existing && planGoals(existing.plan);
    const unchanged = was && goalsPlan(was.goals, was.opening) === plan;
    const season = { name: name.trim(), plan: unchanged ? existing.plan : plan, starts, ends: ends || null };
    const res = await saveSeason(existing, season);
    if (res.status !== "saved") {
      setBusy(false);
      return setError(res.status === "invalid" ? "Check the name and the end date." : "Couldn't save the season. Try again.");
    }
    // So a second Continue (the step's save failed, say) edits this one too.
    setExisting({ id: res.id, position: existing?.position ?? 0, name: season.name, plan: season.plan, startsOn: starts, endsOn: season.ends, notes: existing?.notes ?? [] });
    if (res.added) await onboardingStore.logEvent("season_created", { goals: texts.filter((t) => t.trim()).length });
    await onboardingStore.logEvent("season_written", seasonWritten(opening, texts));
    setBusy(false);
    onDone();
  };

  return (
    <form className="card ob-card" onSubmit={save}>
      <h2>{existing ? "Your season" : "Start a season"}</h2>
      <p className="ob-note">A stretch of time with a few goals, written to future-you. Kept exactly as you write it.</p>
      <label className="field">
        <span className="label">Name</span>
        <input className="input" placeholder="Spring reset" value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="field">
        <span className="label">See you on</span>
        <input className="input" type="date" min={today} value={ends} onChange={(e) => setEnds(e.target.value)} />
      </label>
      <label className="field">
        <span className="label">Opening note (optional)</span>
        <textarea
          className="input"
          rows={3}
          placeholder="What's this season about? Talk to future-you."
          value={opening}
          onChange={(e) => setOpening(e.target.value)}
        />
      </label>

      <span className="label">Goals</span>
      <p className="ob-note">Tip: the seasons that go best have 3–5 goals.</p>
      {goals.map((g, i) => (
        <GoalNote
          key={g.id}
          n={i + 1}
          value={g.text}
          placeholder={placeholders[i]}
          onChange={(text) => setGoals((gs) => gs.map((x) => (x.id === g.id ? { ...x, text } : x)))}
          onRemove={goals.length > 1 ? () => setGoals((gs) => gs.filter((x) => x.id !== g.id)) : undefined}
        />
      ))}
      {goals.length < MAX_GOALS && (
        <button
          type="button"
          className="ob-link"
          style={{ textAlign: "left" }}
          onClick={() => setGoals((gs) => (gs.length >= MAX_GOALS ? gs : [...gs, { id: Math.max(-1, ...gs.map((x) => x.id)) + 1, text: "" }]))}
        >
          + Add goal
        </button>
      )}

      {loadFailed && (
        <p className="ob-error" role="alert">
          Couldn&rsquo;t check for a saved season.{" "}
          <button type="button" className="ob-link" onClick={look}>
            Try again
          </button>
        </p>
      )}
      {error && <p className="ob-error" role="alert">{error}</p>}
      <button type="submit" className="btn btn-primary btn-block" disabled={busy || existing === undefined || !name.trim()}>
        {busy ? "Saving…" : "Continue"}
      </button>
    </form>
  );
}
