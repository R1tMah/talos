import type { GithubProblem } from "./GithubProblem";

/** The owner-facing line for a failed read. `what` finishes "Couldn't load …" when GitHub gave no better reason. */
export function githubProblemText(problem: GithubProblem, what: string): string {
  switch (problem) {
    case "no_token":
      return "Add a GITHUB_TOKEN to show your commits.";
    case "rejected":
      return "GitHub rejected the GITHUB_TOKEN. It may have expired or lack access.";
    case "rate_limited":
      return "GitHub’s request limit is used up for now. Try again in a few minutes.";
    case "failed":
      return `Couldn’t load ${what} from GitHub.`;
  }
}
