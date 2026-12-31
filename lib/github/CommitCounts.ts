export interface CommitCounts {
  login: string;
  /** First day of the year GitHub counted. */
  since: string;
  year: number;
  /** Contributions in private repositories the token can't see; GitHub doesn't say how many are commits. */
  hidden: number;
  repos: { name: string; url: string; isPrivate: boolean; commits: number }[];
  /** Commits by GitHub calendar day, for each repository's latest 100 days with any. */
  days: Record<string, number>;
}
