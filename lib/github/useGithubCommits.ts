"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { addCommits } from "./addCommits";
import type { CommitCounts } from "./CommitCounts";
import type { CommitPage } from "./CommitPage";
import { fetchGithub } from "./fetchGithub";
import { GithubError } from "./GithubError";
import type { GithubProblem } from "./GithubProblem";

const problemOf = (e: unknown): GithubProblem => (e instanceof GithubError ? e.problem : "failed");

/** The counts and the list are separate reads, so one failing leaves the other on screen. */
export function useGithubCommits() {
  const [counts, setCounts] = useState<CommitCounts | null>(null);
  const [countsProblem, setCountsProblem] = useState<GithubProblem | null>(null);
  const [list, setList] = useState<(CommitPage & { page: number }) | null>(null);
  const [listProblem, setListProblem] = useState<GithubProblem | null>(null);
  const [loading, setLoading] = useState(true);
  const latest = useRef(0);

  const load = useCallback(async (refresh: boolean) => {
    const id = ++latest.current;
    const current = () => id === latest.current;
    const q = refresh ? "refresh=1" : "";
    setLoading(true);
    await Promise.all([
      fetchGithub<CommitCounts>(`/api/github?${q}`).then(
        (c) => { if (current()) { setCounts(c); setCountsProblem(null); } },
        (e) => { if (current()) setCountsProblem(problemOf(e)); },
      ),
      fetchGithub<CommitPage>(`/api/github/commits?page=1&${q}`).then(
        (p) => { if (current()) { setList({ ...p, page: 1 }); setListProblem(null); } },
        (e) => { if (current()) setListProblem(problemOf(e)); },
      ),
    ]);
    if (current()) setLoading(false);
  }, []);

  const loadMore = async () => {
    if (!list) return;
    const id = ++latest.current;
    const page = list.page + 1;
    setLoading(true);
    try {
      const next = await fetchGithub<CommitPage>(`/api/github/commits?page=${page}`);
      if (id !== latest.current) return;
      setList({ ...next, commits: addCommits(list.commits, next.commits), page });
      setListProblem(null);
    } catch (e) {
      if (id === latest.current) setListProblem(problemOf(e));
    } finally {
      if (id === latest.current) setLoading(false);
    }
  };

  useEffect(() => {
    void load(false);
    return () => { latest.current++; };
  }, [load]);

  return { counts, countsProblem, list, listProblem, loading, reload: () => load(true), loadMore };
}
