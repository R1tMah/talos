import type { GithubProblem } from "./GithubProblem";

export class GithubError extends Error {
  constructor(readonly problem: GithubProblem, detail: string = problem) {
    super(detail);
  }
}
