export interface ApiCommitSearch {
  total_count: number;
  items: {
    sha: string;
    html_url: string;
    commit: { message: string; author: { date: string } };
    repository: { full_name: string; private: boolean };
  }[];
}
