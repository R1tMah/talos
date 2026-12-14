"use client";

import { useEffect, useState } from "react";
import { Sheet } from "@/components/FormSheet";
import { IconChevron } from "@/components/Icons";
import type { DeleteAccountResult } from "@/lib/account/DeleteAccountResult";
import { signOutHere } from "@/lib/account/signOutHere";
import { clearUserStorage } from "@/lib/account/clearUserStorage";
import { createClient } from "@/utils/supabase/client";

/**
 * Account actions: Sign out, for everyone, and Delete account. Delete is hidden from the owner
 * (the server refuses the owner too) and while it's unknown whether this is the owner. The user
 * types DELETE; a failure says what's still there and the same button tries again.
 */
export function AccountSection({ heading = "Account" }: { heading?: string | null } = {}) {
  const [owner, setOwner] = useState<boolean | null>(null);
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    createClient().rpc("is_owner").then(({ data, error }) => setOwner(error ? null : data === true));
  }, []);

  const [signingOut, setSigningOut] = useState(false);

  const close = () => {
    if (busy) return;
    setOpen(false);
    setTyped("");
    setError(null);
  };

  const submit = async () => {
    setBusy(true);
    setError(null);
    let r: DeleteAccountResult | null = null;
    try {
      const res = await fetch("/api/account/delete", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ confirm: typed }) });
      r = (await res.json()) as DeleteAccountResult;
    } catch {}
    if (r?.status === "deleted") {
      // The session's tokens outlive the user; clear them here so nothing tries to use them.
      await createClient().auth.signOut({ scope: "local" }).catch(() => {});
      clearUserStorage();
      window.location.replace("/login");
      return;
    }
    setBusy(false);
    setError(r ? r.detail : "Couldn't reach the server, so some of it may be deleted. Try again: it picks up where it stopped.");
  };

  const signOut = () => {
    setSigningOut(true);
    signOutHere();
  };

  return (
    <>
      {heading && <span className="label group-title">{heading}</span>}
      <div className="card list">
        <button type="button" className="row" onClick={signOut} disabled={signingOut}>
          <span className="row-label">{signingOut ? "Signing out…" : "Sign out"}</span>
        </button>
        {owner === false && (
          <button type="button" className="row" onClick={() => setOpen(true)}>
            <span className="row-label" style={{ color: "var(--danger)" }}>Delete account</span>
            <IconChevron />
          </button>
        )}
      </div>

      {open && (
        <Sheet title="Delete account" onClose={close}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (typed === "DELETE" && !busy) submit();
            }}
          >
            <p className="muted" style={{ marginTop: 0 }}>
              This deletes everything you&rsquo;ve put in TALOS, for good: every entry, chat, file and setting, your
              Google and Plaid connections, and your sign-in. It can&rsquo;t be undone. Export first if you want a copy
              (Settings &gt; Data).
            </p>
            <label className="field full">
              <span className="field-label">
                <span className="label">Type DELETE to confirm</span>
              </span>
              <input className="input" value={typed} autoComplete="off" autoCapitalize="characters" onChange={(e) => setTyped(e.target.value)} disabled={busy} />
            </label>
            {error && (
              <p role="alert" style={{ color: "var(--danger)", fontSize: "var(--t-sm)", margin: "var(--s-3) 0 0" }}>
                {error}
              </p>
            )}
            <div className="sheet-actions">
              <button type="button" className="btn" onClick={close} disabled={busy}>
                Cancel
              </button>
              <button type="submit" className="btn btn-danger" disabled={typed !== "DELETE" || busy}>
                {busy ? "Deleting…" : error ? "Try again" : "Delete account"}
              </button>
            </div>
          </form>
        </Sheet>
      )}
    </>
  );
}
