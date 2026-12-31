import type { GithubProblem } from "./GithubProblem";

/**
 * What a GitHub response says went wrong, or null for a good one. A 403 is either the rate limit
 * or a token without access; only the headers tell them apart. GraphQL reports its own errors,
 * the rate limit included, inside a 200.
 */
export function githubResponseProblem(status: number, headers: Headers, body: unknown): GithubProblem | null {
  if (status === 429 || (status === 403 && (headers.get("x-ratelimit-remaining") === "0" || headers.has("retry-after")))) return "rate_limited";
  if (status === 401 || status === 403) return "rejected";
  if (status < 200 || status >= 300) return "failed";
  const errors = (body as { errors?: { type?: string }[] } | null)?.errors;
  if (!errors?.length) return null;
  return errors.some((e) => e.type === "RATE_LIMITED") ? "rate_limited" : "failed";
}
