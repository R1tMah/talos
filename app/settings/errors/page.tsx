"use client";

import { IconChevron } from "@/components/Icons";
import { PageSkeleton } from "@/components/Skeleton";
import { EmptyState, ScreenHeader } from "@/components/ui";
import { useAppErrors } from "@/lib/appErrorsData";
import { fmtOpenFor } from "@/lib/date";
import type { ErrorGroup } from "@/lib/errors/groupErrors";
import { OWNER_ID } from "@/lib/ownerId";

const who = (id: string) => (id === OWNER_ID ? "you" : id.slice(0, 8));

function usersLine(g: ErrorGroup) {
  const parts = g.users.map(who);
  if (g.anonymous) parts.push(`${g.anonymous}× no user`);
  return parts.join(", ");
}

function Group({ g }: { g: ErrorGroup }) {
  const people = g.users.length;
  return (
    <details className="card list archived-acc">
      <summary style={{ alignItems: "flex-start", gap: "var(--s-3)", padding: "var(--s-3) var(--s-4)" }}>
        <span style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0, flex: 1 }}>
          <span className="row-label" style={{ whiteSpace: "normal", overflowWrap: "anywhere" }}>{g.latest.message}</span>
          <span className="cell-sub num">
            {g.count}× · {people} {people === 1 ? "user" : "users"} · last {fmtOpenFor(g.lastSeen)} ago · {g.sources.join(", ")}
          </span>
        </span>
        <IconChevron />
      </summary>
      <div className="pad" style={{ display: "flex", flexDirection: "column", gap: "var(--s-2)", fontSize: "var(--t-sm)", padding: "var(--s-3) var(--s-4)" }}>
        <span>Routes: {g.routes.join(", ") || "–"}</span>
        <span>Users: {usersLine(g) || "–"}</span>
        <span className="num">
          First {new Date(g.firstSeen).toLocaleString()} · last {new Date(g.lastSeen).toLocaleString()}
        </span>
        {g.latest.digest && <span className="num">Digest {g.latest.digest}</span>}
        {g.latest.user_agent && <span className="muted">{g.latest.user_agent}</span>}
        {g.latest.stack && (
          <pre style={{ margin: 0, whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontSize: "var(--t-xs)", color: "var(--text-2)" }}>
            {g.latest.stack}
          </pre>
        )}
      </div>
    </details>
  );
}

/** Owner only: every error of the last 30 days, one row per kind, the most recent first. */
export default function ErrorsPage() {
  const { groups, failed, reload } = useAppErrors();
  if (!groups) {
    return failed ? (
      <main className="screen">
        <ScreenHeader title="Errors" back="/settings/app" />
        <p role="alert" className="muted">
          Failed.{" "}
          <button type="button" className="btn btn-sm" onClick={reload}>
            Retry
          </button>
        </p>
      </main>
    ) : (
      <PageSkeleton />
    );
  }
  return (
    <main className="screen">
      <ScreenHeader title="Errors" back="/settings/app" />
      <p className="muted" style={{ margin: 0, fontSize: "var(--t-sm)" }}>
        Server errors, cron failures and crashes in the app, everyone&apos;s, for 30 days. A new kind pushes to your devices, at most once an hour.
      </p>
      {groups.length === 0 ? (
        <div className="card">
          <EmptyState text="No errors." />
        </div>
      ) : (
        groups.map((g) => <Group key={g.fingerprint} g={g} />)
      )}
    </main>
  );
}
