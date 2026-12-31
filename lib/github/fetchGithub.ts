import { GithubError } from "./GithubError";
import type { GithubProblem } from "./GithubProblem";

const PROBLEMS: readonly unknown[] = ["no_token", "rejected", "rate_limited"] satisfies GithubProblem[];

/** Reads one of the app's /api/github routes, in the browser. Throws a GithubError. */
export async function fetchGithub<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store" });
  const body = await res.json().catch(() => null);
  if (!res.ok || !body) throw new GithubError(PROBLEMS.includes(body?.error) ? body.error : "failed");
  return body as T;
}
