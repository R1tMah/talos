import { NextResponse } from "next/server";
import { ownerDb } from "@/lib/access/ownerDb";
import type { ApiContributions } from "@/lib/github/ApiContributions";
import { CONTRIBUTIONS_QUERY } from "@/lib/github/CONTRIBUTIONS_QUERY";
import { githubAnswer } from "@/lib/github/githubAnswer";
import { githubRequest } from "@/lib/github/githubRequest";
import { shapeCounts } from "@/lib/github/shapeCounts";

/** The owner's commit counts for the last year, live from GitHub. Nothing is stored. */
export async function GET(req: Request) {
  const owner = await ownerDb();
  if (owner instanceof NextResponse) return owner;
  const force = new URL(req.url).searchParams.has("refresh");
  return githubAnswer("counts", force, async () => shapeCounts(await githubRequest<ApiContributions>("/graphql", CONTRIBUTIONS_QUERY)));
}
