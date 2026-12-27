import styles from "@/components/BetaCandidates.module.css";
import { SectionTitle } from "@/components/ui";
import type { ActivityRow } from "@/lib/people/ActivityRow";
import { activityLines } from "@/lib/people/activityLines";

/**
 * How much an account uses TALOS: its live entries in each tracker and the day of the latest,
 * counts only. Null rows mean the read failed, as it does until the database has the function.
 */
export function PersonActivitySection({ rows, today }: { rows: ActivityRow[] | null; today: string }) {
  if (!rows) {
    return (
      <>
        <SectionTitle>Activity</SectionTitle>
        <p className="faint" style={{ margin: 0, fontSize: "var(--t-sm)" }}>Activity isn&rsquo;t available yet.</p>
      </>
    );
  }
  const { lines, none } = activityLines(rows, today);
  return (
    <>
      <SectionTitle>Activity</SectionTitle>
      <div className="card pad">
        {lines.length ? (
          <dl className={`num ${styles.dates}`} style={{ margin: 0 }}>
            {lines.map((l) => (
              <div key={l.label} style={{ display: "contents" }}>
                <dt>{l.label}</dt>
                <dd>{l.entries} · last {l.last}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p style={{ margin: 0, fontSize: "var(--t-sm)" }}>No entries yet.</p>
        )}
        {lines.length > 0 && none.length > 0 && (
          <p className="faint" style={{ margin: "var(--s-3) 0 0", fontSize: "var(--t-sm)" }}>Nothing yet in: {none.join(", ")}</p>
        )}
      </div>
    </>
  );
}
