import { NextResponse } from "next/server";
import { ownerDb } from "@/lib/access/ownerDb";
import type { ApiCommitSearch } from "@/lib/github/ApiCommitSearch";
import { COMMITS_PER_PAGE } from "@/lib/github/COMMITS_PER_PAGE";
import { githubAnswer } from "@/lib/github/githubAnswer";
import { githubRequest } from "@/lib/github/githubRequest";
import { SEARCH_LIMIT } from "@/lib/github/SEARCH_LIMIT";
import { shapeCommitPage } from "@/lib/github/shapeCommitPage";

/** A page of the owner's commits, newest first (`?page=`, from 1), live from GitHub's commit search. */
export async function GET(req: Request) {
  const owner = await ownerDb();
  if (owner instanceof NextResponse) return owner;
  const params = new URL(req.url).searchParams;
  const page = Math.min(Math.max(1, Math.trunc(Number(params.get("page"))) || 1), Math.ceil(SEARCH_LIMIT / COMMITS_PER_PAGE));
  return githubAnswer(`commits:${page}`, params.has("refresh"), async () =>
    // @me is whoever the token belongs to.
    shapeCommitPage(await githubRequest<ApiCommitSearch>(`/search/commits?q=author:@me&sort=author-date&order=desc&per_page=${COMMITS_PER_PAGE}&page=${page}`), page));
}
