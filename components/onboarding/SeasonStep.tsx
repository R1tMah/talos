"use client";

import { useEffect, useState } from "react";
import { addDays, logicalToday } from "@/lib/date";
import { goalsPlan } from "@/lib/onboarding/goalsPlan";
import { onboardingStore } from "@/lib/onboarding/onboardingStore";
import { planGoals } from "@/lib/onboarding/planGoals";
import { saveSeason } from "@/lib/onboarding/saveSeason";
import { seasonProblem } from "@/lib/seasons";
import { loadSeasons, type Season } from "@/lib/seasonsData";
import { GoalNote } from "./GoalNote";

// Things to do, not results to reach: a habit can be logged every day, a result only at the end.
const PLACEHOLDERS = ["Log what I eat every day", "Apply to 5 jobs a week", "Journal for 10 minutes before bed"];

const withIds = (texts: string[]) => texts.map((text, id) => ({ id, text }));

/**
 * The season's name, end date and its goals, each a short note. A user who already has a
 * season (they came Back to this step, or reopened it) sees it filled in, and Continue edits
 * it rather than adding another. `intents` are the answers to "What brings you here?", for
 * the placeholders.
 */
export function SeasonStep({ intents, onDone }: { intents: string[]; onDone: () => void }) {
  const today = logicalToday();
  // undefined while looking for a season already saved; null when there's none.
  const [existing, setExisting] = useState<Season | null | undefined>(undefined);
  const [loadFailed, setLoadFailed] = useState(false);
  const [name, setName] = useState("");
  const [ends, setEnds] = useState(() => addDays(today, 90));
  // An id each, so removing a goal doesn't hand its height (or focus) to the next one.
  const [goals, setGoals] = useState(() => withIds(["", "", ""]));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const texts = goals.map((g) => g.text);

  const look = async () => {
    setLoadFailed(false);
    const rows = await loadSeasons();
    if (!rows) return setLoadFailed(true);
    const s = rows[0] ?? null;
    if (s) {
      setName(s.name);
      setEnds(s.endsOn ?? "");
      const restored = planGoals(s.plan);
      setGoals(withIds(restored.length ? restored : [""]));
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
    setBusy(true);
    setError(null);
    const season = { name: name.trim(), plan: goalsPlan(texts), starts, ends: ends || null };
    const res = await saveSeason(existing, season);
    if (res.status !== "saved") {
      setBusy(false);
      return setError(res.status === "invalid" ? "Check the name and the end date." : "Couldn't save the season. Try again.");
    }
    // So a second Continue (the step's save failed, say) edits this one too.
    setExisting({ id: res.id, position: existing?.position ?? 0, name: season.name, plan: season.plan, startsOn: starts, endsOn: season.ends, notes: existing?.notes ?? [] });
    if (res.added) await onboardingStore.logEvent("season_created", { goals: texts.filter((t) => t.trim()).length });
    setBusy(false);
    onDone();
  };

  return (
    <form className="card ob-card" onSubmit={save}>
      <h2>{existing ? "Your season" : "Start a season"}</h2>
      <p className="ob-note">A stretch of time with a few goals. Talos keeps you on them.</p>
      <label className="field">
        <span className="label">Name</span>
        <input className="input" placeholder="Spring reset" value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="field">
        <span className="label">Ends</span>
        <input className="input" type="date" min={today} value={ends} onChange={(e) => setEnds(e.target.value)} />
      </label>

      <span className="label">Goals</span>
      {goals.map((g, i) => (
        <GoalNote
          key={g.id}
          n={i + 1}
          value={g.text}
          placeholder={PLACEHOLDERS[i]}
          onChange={(text) => setGoals((gs) => gs.map((x) => (x.id === g.id ? { ...x, text } : x)))}
          onRemove={() => setGoals((gs) => gs.filter((x) => x.id !== g.id))}
        />
      ))}
      <button
        type="button"
        className="ob-link"
        style={{ textAlign: "left" }}
        onClick={() => setGoals((gs) => [...gs, { id: Math.max(-1, ...gs.map((x) => x.id)) + 1, text: "" }])}
      >
        + Add a goal
      </button>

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
