"use client";

/** Above the status list: why stages can't be picked, a retry, or how many statuses have none yet. */
export function StatusStageNote({ status, unclassified, onRetry }: {
  status: "loading" | "ready" | "unavailable" | "failed";
  unclassified: number;
  onRetry: () => void;
}) {
  if (status === "failed") {
    return (
      <p role="alert" className="status-stage-note">
        Couldn&apos;t load stages. <button type="button" className="btn btn-sm" onClick={onRetry}>Retry</button>
      </p>
    );
  }
  if (status === "unavailable") {
    return <p className="status-stage-note faint">Stages can&apos;t be changed yet: this database needs an update first. Starting statuses show their usual stage.</p>;
  }
  if (status === "ready" && unclassified > 0) {
    return (
      <p className="status-stage-note faint">
        {unclassified === 1 ? "1 status has" : `${unclassified} statuses have`} no stage yet. Choose one so its applications count in the right place.
      </p>
    );
  }
  return null;
}
