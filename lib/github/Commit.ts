export interface Commit {
  sha: string;
  title: string;
  url: string;
  repo: string;
  isPrivate: boolean;
  /** When it was written, with its offset. */
  at: string;
}
