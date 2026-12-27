"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ScreenHeader } from "@/components/ui";
import { pausedText } from "@/lib/access/pausedText";
import { privateKeyring } from "@/lib/privateJournals/privateKeyring";
import { createClient } from "@/utils/supabase/client";

const SIGNED_OUT = ["/login", "/privacy", "/terms"];

/**
 * Covers the app when the owner has disabled this account (Settings > People). Their session
 * keeps working for up to an hour after, but every paid route already refuses them, so this
 * says why rather than leaving screens failing. Checked again on each navigation.
 */
export function AccountPaused() {
  const path = usePathname();
  const [paused, setPaused] = useState(false);
  const signedOut = SIGNED_OUT.includes(path) || path.startsWith("/oauth");

  useEffect(() => {
    if (signedOut) return;
    const db = createClient();
    db.auth.getClaims().then(async ({ data }) => {
      const userId = data?.claims?.sub;
      if (!userId) return;
      const { data: row } = await db.from("account_access").select("disabled_at").eq("user_id", userId).maybeSingle();
      setPaused(!!row?.disabled_at);
    });
  }, [path, signedOut]);

  if (!paused || signedOut) return null;
  const signOut = async () => {
    await createClient().auth.signOut();
    await privateKeyring.forget();
    location.replace("/login");
  };
  return (
    <main className="screen" role="alertdialog" aria-label="Account paused" style={{ position: "fixed", inset: 0, zIndex: 1000, background: "var(--bg)", overflow: "auto" }}>
      <ScreenHeader title="TALOS" />
      <div className="card pad">
        <p style={{ margin: 0 }}>{pausedText()}</p>
        <div className="sheet-actions">
          <button type="button" className="btn" onClick={signOut}>
            Sign out
          </button>
        </div>
      </div>
    </main>
  );
}
