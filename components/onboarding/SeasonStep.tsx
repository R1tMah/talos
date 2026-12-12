"use client";

import { useState } from "react";
import { addDays, logicalToday } from "@/lib/date";
import { goalsPlan } from "@/lib/onboarding/goalsPlan";
import { onboardingStore } from "@/lib/onboarding/onboardingStore";
import { seasonProblem } from "@/lib/seasons";
import { seasonsApi } from "@/lib/seasonsData";
import { GoalNote } from "./GoalNote";

const PLACEHOLDERS = ["Lose 10 lb", "Hit 150g protein a day", "Apply to 5 jobs a week"];

/** The season's name, end date and its goals, each a short note. */
export function SeasonStep({ onDone }: { onDone: () => void }) {
  const today = logicalToday();
  const [name, setName] = useState("");
  const [ends, setEnds] = useState(() => addDays(today, 90));
  // An id each, so removing a goal doesn't hand its height (or focus) to the next one.
  const [goals, setGoals] = useState(() => ["", "", ""].map((text, id) => ({ id, text })));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const texts = goals.map((g) => g.text);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem = seasonProblem({ name, starts: today, ends });
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    const res = await seasonsApi.add(name.trim(), goalsPlan(texts), today, ends || null);
    if (res.status !== "saved") {
      setBusy(false);
      return setError(res.status === "invalid" ? "Check the name and the end date." : "Couldn't save the season. Try again.");
    }
    await onboardingStore.logEvent("season_created", { goals: texts.filter((t) => t.trim()).length });
    onDone();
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

      {error && <p className="ob-error" role="alert">{error}</p>}
      <button type="submit" className="btn btn-primary btn-block" disabled={busy || !name.trim()}>
        {busy ? "Saving…" : "Continue"}
      </button>
    </form>
  );
}
