"use client";

import { LoadFailed } from "@/components/LoadFailed";
import { Skel } from "@/components/Skeleton";
import { SummaryStrip } from "@/components/StatCard";
import { ArchiveButton, ArchivedBar } from "@/components/TabArchive";
import { ScreenHeader, SectionTitle, Tag } from "@/components/ui";
import { fmtFullDay, fmtNum, todayISO } from "@/lib/date";
import { commitFigures } from "@/lib/github/commitFigures";
import { githubProblemText } from "@/lib/github/githubProblemText";
import { useGithubCommits } from "@/lib/github/useGithubCommits";
import { CommitDays } from "./CommitDays";
import { CommitRow } from "./CommitRow";
import styles from "./github.module.css";

/** Commit counts and the latest commits, live from GitHub: facts only, nothing stored. */
export function GithubCommitsScreen() {
  const { counts, countsProblem, list, listProblem, loading, reload, loadMore } = useGithubCommits();
  const figures = counts && commitFigures(counts.days, todayISO());
  // The same reason twice (no token, a rejected one) is said once.
  const sameProblem = countsProblem !== null && countsProblem !== "failed" && countsProblem === listProblem;

  return (
    <main className="screen">
      <ScreenHeader
        title="GitHub"
        back="/tabs"
        right={
          <>
            <button type="button" className="btn btn-sm" disabled={loading} onClick={reload}>
              {loading ? "Loading…" : "Refresh"}
            </button>
            <ArchiveButton tab="github" />
          </>
        }
      />
      <ArchivedBar tab="github" />
      {countsProblem && <LoadFailed message={githubProblemText(countsProblem, "your commit counts")} onRetry={loading ? undefined : reload} />}
      {counts && figures ? (
        <>
          <SummaryStrip
            items={[
              { label: "This week", value: fmtNum(figures.week), sub: "Since Monday" },
              { label: "This month", value: fmtNum(figures.month), sub: "Since the 1st" },
              { label: "Past year", value: fmtNum(counts.year), sub: `Since ${fmtFullDay(counts.since)}` },
            ]}
          />
          <p className={`muted ${styles.note}`}>
            As counted on {counts.login}&rsquo;s GitHub profile: commits on each repository&rsquo;s main branch. Work on other branches counts once it&rsquo;s merged there.
          </p>

          <SectionTitle>Last 30 days</SectionTitle>
          <CommitDays days={figures.last30} />

          <SectionTitle>By repository, past year</SectionTitle>
          {counts.repos.length ? (
            <section className="card list">
              {counts.repos.map((r) => (
                <a key={r.name} className="row" href={r.url} target="_blank" rel="noopener noreferrer">
                  <span className={`row-label ${styles.wrap}`}>
                    {r.name} {r.isPrivate && <Tag tone="tag-outline">Private</Tag>}
                  </span>
                  <span className="row-value num">{fmtNum(r.commits)}</span>
                </a>
              ))}
            </section>
          ) : (
            <p className="muted">No commits in the past year.</p>
          )}
          {counts.hidden > 0 && (
            <p className={`muted ${styles.note}`}>
              Not included: {fmtNum(counts.hidden)} contributions in private repositories this token can&rsquo;t see.
            </p>
          )}
        </>
      ) : (
        !countsProblem && (
          <div className={styles.loading} aria-busy="true" aria-label="Loading commit counts">
            <Skel h={76} r={16} />
            <Skel h={150} r={16} />
            <Skel h={200} r={16} />
          </div>
        )
      )}

      {!(sameProblem && !list) && <SectionTitle>Recent commits</SectionTitle>}
      {list ? (
        list.commits.length ? (
          <>
            <p className={`muted ${styles.note}`}>
              {fmtNum(list.total)} found by GitHub&rsquo;s search across all years, so it&rsquo;s a different count from the past year above.
            </p>
            <section className="card list">
              {list.commits.map((c) => <CommitRow key={c.sha} commit={c} />)}
            </section>
          </>
        ) : (
          <p className="muted">No commits found.</p>
        )
      ) : (
        !listProblem && <Skel h={260} r={16} />
      )}
      {listProblem && !sameProblem && (
        <LoadFailed message={githubProblemText(listProblem, "commits")} onRetry={loading ? undefined : list ? loadMore : reload} />
      )}
      {list?.more && !listProblem && (
        <button type="button" className="btn" disabled={loading} onClick={loadMore}>
          {loading ? "Loading…" : "Load more"}
        </button>
      )}
    </main>
  );
}
