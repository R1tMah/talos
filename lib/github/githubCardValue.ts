import { fmtNum } from "@/lib/date";
import type { GithubProblem } from "./GithubProblem";

const PROBLEM: Record<GithubProblem, string> = {
  no_token: "No token",
  rejected: "Token rejected",
  rate_limited: "Rate limited",
  failed: "Failed",
};

/** The Home card's number, or in a few words why there isn't one: a failed read never passes for 0 commits. */
export function githubCardValue(week: number | null, problem: GithubProblem | null): string {
  if (problem) return PROBLEM[problem];
  return week === null ? "–" : fmtNum(week);
}
