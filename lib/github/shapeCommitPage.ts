import type { ApiCommitSearch } from "./ApiCommitSearch";
import type { CommitPage } from "./CommitPage";
import { COMMITS_PER_PAGE } from "./COMMITS_PER_PAGE";
import { SEARCH_LIMIT } from "./SEARCH_LIMIT";

export function shapeCommitPage(res: ApiCommitSearch, page: number): CommitPage {
  return {
    total: res.total_count,
    commits: res.items.map((i) => ({
      sha: i.sha,
      title: i.commit.message.split("\n", 1)[0].trim() || "(no message)",
      url: i.html_url,
      repo: i.repository.full_name,
      isPrivate: i.repository.private,
      at: i.commit.author.date,
    })),
    more: page * COMMITS_PER_PAGE < Math.min(res.total_count, SEARCH_LIMIT),
  };
}
