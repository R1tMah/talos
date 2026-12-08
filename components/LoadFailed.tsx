/**
 * The app's short line for a read that failed. A section that renders nothing when its read
 * fails looks like "nothing to do", so it shows this instead. Retry appears only when the
 * caller can reload.
 */
export function LoadFailed({ onRetry }: { onRetry?: () => void }) {
  return (
    <p role="alert" className="muted" style={{ margin: 0 }}>
      Failed.
      {onRetry && (
        <>
          {" "}
          <button type="button" className="btn btn-sm" onClick={onRetry}>
            Retry
          </button>
        </>
      )}
    </p>
  );
}
