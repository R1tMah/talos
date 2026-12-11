"use client";

import { useMemo, useState } from "react";
import { addDays, logicalToday } from "@/lib/date";
import { applyStartingTabs } from "@/lib/onboarding/applyStartingTabs";
import { goalChip, type Goal } from "@/lib/onboarding/goalChip";
import { GOAL_TABS } from "@/lib/onboarding/goalTabs";
import { goalsPlan } from "@/lib/onboarding/goalsPlan";
import { onboardingStore } from "@/lib/onboarding/onboardingStore";
import { seasonProblem } from "@/lib/seasons";
import { seasonsApi } from "@/lib/seasonsData";

const NONE = "";

/** The season's name, end date and up to five goals, each with a tab chip. `onDone` says whether the tabs were set too. */
export function SeasonStep({ onDone }: { onDone: (tabsApplied: boolean) => void }) {
  const today = logicalToday();
  const [name, setName] = useState("");
  const [ends, setEnds] = useState(() => addDays(today, 90));
  const [goals, setGoals] = useState<Goal[]>([{ text: "" }, { text: "" }, { text: "" }]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const tabs = useMemo(() => [...new Set(goals.filter((g) => g.text.trim()).flatMap((g) => goalChip(g) ?? []))], [goals]);
  const setGoal = (i: number, change: Partial<Goal>) => setGoals((gs) => gs.map((g, j) => (j === i ? { ...g, ...change } : g)));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem = seasonProblem({ name, starts: today, ends });
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    const res = await seasonsApi.add(name.trim(), goalsPlan(goals.map((g) => g.text)), today, ends || null);
    if (res.status !== "saved") {
      setBusy(false);
      return setError(res.status === "invalid" ? "Check the name and the end date." : "Couldn't save the season. Try again.");
    }
    await onboardingStore.logEvent("season_created", { goals: goals.filter((g) => g.text.trim()).length });
    // Not worth stopping for: the season is saved (a retry would add a second one), and the
    // tabs only pick the first-log examples, which fall back to general ones.
    await onboardingStore.setTabs(tabs).catch(() => {});
    onDone(await applyStartingTabs(tabs));
  };

  return (
    <form className="card ob-card" onSubmit={save}>
      <h2>Start a season</h2>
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
      {goals.map((g, i) => {
        const chip = g.text.trim() ? goalChip(g) : null;
        return (
          <div key={i} className="ob-goal">
            <input
              className="input"
              aria-label={`Goal ${i + 1}`}
              placeholder={["Lose 10 lb", "Hit 150g protein a day", "Apply to 5 jobs a week", "", ""][i]}
              value={g.text}
              onChange={(e) => setGoal(i, { text: e.target.value })}
            />
            {g.text.trim() && (
              <select
                className="ob-goal-chip"
                data-none={chip ? undefined : ""}
                aria-label={`Tab for goal ${i + 1}`}
                value={chip ?? NONE}
                onChange={(e) => setGoal(i, { tab: e.target.value || null })}
              >
                <option value={NONE}>{chip ? "No tab" : "+ Pick a tab"}</option>
                {GOAL_TABS.map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.label}
                  </option>
                ))}
              </select>
            )}
          </div>
        );
      })}
      {goals.length < 5 && (
        <button type="button" className="ob-link" style={{ textAlign: "left" }} onClick={() => setGoals((gs) => [...gs, { text: "" }])}>
          + Add a goal
        </button>
      )}
      <p className="ob-note">Fewer goals stick better. Three is plenty.</p>

      {error && <p className="ob-error" role="alert">{error}</p>}
      <button type="submit" className="btn btn-primary btn-block" disabled={busy || !name.trim()}>
        {busy ? "Saving…" : "Continue"}
      </button>
    </form>
  );
}
