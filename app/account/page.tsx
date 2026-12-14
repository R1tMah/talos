"use client";

import { useCallback, useEffect, useState } from "react";
import { AccountSection } from "@/components/AccountSection";
import { SignedInCard, type SignedInCardState } from "@/components/SignedInCard";
import { ScreenHeader } from "@/components/ui";
import { accountFromClaims } from "@/lib/account/accountFromClaims";
import { useIsOwner } from "@/lib/useIsOwner";
import { createClient } from "@/utils/supabase/client";

/** Account tab: shows who is signed in here, plus Sign out (and Delete account for non-owners). */
export default function AccountPage() {
  const [account, setAccount] = useState<SignedInCardState>("loading");
  const owner = useIsOwner();

  const load = useCallback(async () => {
    setAccount("loading");
    try {
      const { data, error } = await createClient().auth.getClaims();
      if (error) {
        setAccount("failed");
        return;
      }
      setAccount(accountFromClaims((data?.claims as Record<string, unknown> | undefined) ?? null));
    } catch {
      setAccount("failed");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <main className="screen">
      <ScreenHeader title="ACCOUNT" brand />
      <SignedInCard account={account} owner={owner} onRetry={load} />
      <AccountSection heading="Session" />
    </main>
  );
}
