import type { Commit } from "./Commit";

export interface CommitPage {
  total: number;
  commits: Commit[];
  more: boolean;
}
