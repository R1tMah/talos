"use client";

import { useState } from "react";
import { signOutHere } from "@/lib/account/signOutHere";

/** For someone who signed in with the wrong account: the same sign-out as Settings > Account. */
export function SignOutLink() {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="ob-signout"
      disabled={busy}
      onClick={() => {
        setBusy(true);
        signOutHere();
      }}
    >
      {busy ? "Signing out…" : "Sign out"}
    </button>
  );
}
