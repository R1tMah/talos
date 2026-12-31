import { Tag } from "@/components/ui";
import { fmtDay, fmtFullDay, toISO, todayISO } from "@/lib/date";
import type { Commit } from "@/lib/github/Commit";
import styles from "./github.module.css";

export function CommitRow({ commit }: { commit: Commit }) {
  const at = new Date(commit.at);
  const day = toISO(at);
  const date = day.slice(0, 4) === todayISO().slice(0, 4) ? fmtDay(day) : fmtFullDay(day);
  return (
    <a className={`row ${styles.commit}`} href={commit.url} target="_blank" rel="noopener noreferrer">
      <span className={styles.wrap}>{commit.title}</span>
      <span className={`num ${styles.meta}`}>
        {commit.repo} {commit.isPrivate && <Tag tone="tag-outline">Private</Tag>} · {date}, {at.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
      </span>
    </a>
  );
}
