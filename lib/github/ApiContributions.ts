export interface ApiContributions {
  data: {
    viewer: {
      login: string;
      contributionsCollection: {
        startedAt: string;
        totalCommitContributions: number;
        restrictedContributionsCount: number;
        commitContributionsByRepository: {
          repository: { nameWithOwner: string; url: string; isPrivate: boolean };
          contributions: { totalCount: number; nodes: { occurredAt: string; commitCount: number }[] };
        }[];
      };
    };
  };
}
