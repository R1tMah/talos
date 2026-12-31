// contributionCalendar isn't used: its days also count pull requests, issues and new repositories.
export const CONTRIBUTIONS_QUERY = `{
  viewer {
    login
    contributionsCollection {
      startedAt
      totalCommitContributions
      restrictedContributionsCount
      commitContributionsByRepository(maxRepositories: 100) {
        repository { nameWithOwner url isPrivate }
        contributions(first: 100, orderBy: { field: OCCURRED_AT, direction: DESC }) {
          totalCount
          nodes { occurredAt commitCount }
        }
      }
    }
  }
}`;
