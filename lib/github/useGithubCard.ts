"use client";

import { useEffect, useState } from "react";
import { todayISO } from "@/lib/date";
import type { CommitCounts } from "./CommitCounts";
import { commitFigures } from "./commitFigures";
import { fetchGithub } from "./fetchGithub";
import { githubCardValue } from "./githubCardValue";
import { GithubError } from "./GithubError";
import type { GithubProblem } from "./GithubProblem";

type Answer = { days: Record<string, number> } | { problem: GithubProblem };

// The last answer, so coming back to Home shows it while GitHub is read again.
let last: Answer | null = null;

/** This week's, today's and this month's commits for the Home card, live from GitHub. Reads nothing unless `on`. */
export function useGithubCard(on: boolean) {
  const [answer, setAnswer] = useState(last);
  useEffect(() => {
    if (!on) return;
    let gone = false;
    fetchGithub<CommitCounts>("/api/github")
      .then(({ days }): Answer => ({ days }), (e): Answer => ({ problem: e instanceof GithubError ? e.problem : "failed" }))
      .then((a) => {
        last = a;
        if (!gone) setAnswer(a);
      });
    return () => { gone = true; };
  }, [on]);

  const shown = on ? answer : null;
  const problem = shown && "problem" in shown ? shown.problem : null;
  const f = shown && "days" in shown ? commitFigures(shown.days, todayISO()) : null;
  const figures = f && { week: f.week, month: f.month, today: f.last30[29].commits };
  return { figures, problem, week: githubCardValue(figures?.week ?? null, problem) };
}
