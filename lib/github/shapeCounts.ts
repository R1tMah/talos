import type { ApiContributions } from "./ApiContributions";
import type { CommitCounts } from "./CommitCounts";

export function shapeCounts({ data: { viewer } }: ApiContributions): CommitCounts {
  const c = viewer.contributionsCollection;
  const days: Record<string, number> = {};
  for (const r of c.commitContributionsByRepository) {
    for (const n of r.contributions.nodes) {
      // occurredAt is a day, not an instant: its UTC date is the day on GitHub's calendar.
      const day = n.occurredAt.slice(0, 10);
      days[day] = (days[day] ?? 0) + n.commitCount;
    }
  }
  return {
    login: viewer.login,
    since: c.startedAt.slice(0, 10),
    year: c.totalCommitContributions,
    hidden: c.restrictedContributionsCount,
    repos: c.commitContributionsByRepository
      .map((r) => ({ name: r.repository.nameWithOwner, url: r.repository.url, isPrivate: r.repository.isPrivate, commits: r.contributions.totalCount }))
      .sort((a, b) => b.commits - a.commits),
    days,
  };
}
