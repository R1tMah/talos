"use client";

import type { AccountInfo } from "@/lib/account/accountFromClaims";

export type SignedInCardState = AccountInfo | null | "loading" | "failed";

/** Card on the Account tab showing which account is currently signed in. */
export function SignedInCard({
  account,
  owner,
  onRetry,
}: {
  account: SignedInCardState;
  owner: boolean | null;
  onRetry: () => void;
}) {
  const roleLabel = owner === true ? "Owner" : owner === false ? "Beta" : null;
  const metaParts =
    account && account !== "loading" && account !== "failed"
      ? [account.provider, roleLabel].filter((x): x is string => Boolean(x))
      : [];

  return (
    <>
      <span className="label group-title">Signed in</span>
      {account === "loading" ? (
        <div className="card pad">
          <span className="muted">Loading account…</span>
        </div>
      ) : account === "failed" ? (
        <div className="card list">
          <div className="row">
            <span className="row-label" style={{ color: "var(--danger)" }}>
              Couldn&rsquo;t load account.
            </span>
            <button type="button" className="btn btn-sm" onClick={onRetry}>
              Retry
            </button>
          </div>
        </div>
      ) : !account ? (
        <div className="card pad">
          <span className="muted">Not signed in.</span>
        </div>
      ) : (
        <div className="card pad" style={{ display: "grid", gap: "var(--s-1)", minWidth: 0 }}>
          {account.name && account.name !== account.email && (
            <span style={{ fontWeight: 600, fontSize: "var(--t-lg)", overflowWrap: "anywhere" }}>{account.name}</span>
          )}
          <span
            style={{
              fontWeight: account.name && account.name !== account.email ? 500 : 600,
              fontSize: account.name && account.name !== account.email ? "var(--t-md)" : "var(--t-lg)",
              color: account.name && account.name !== account.email ? "var(--text-2)" : "var(--text)",
              overflowWrap: "anywhere",
            }}
          >
            {account.email ?? "Signed in"}
          </span>
          {metaParts.length > 0 && (
            <span className="muted" style={{ fontSize: "var(--t-sm)" }}>
              {metaParts.join(" · ")}
            </span>
          )}
        </div>
      )}
    </>
  );
}
