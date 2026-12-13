"use client";

import type { ReactNode } from "react";
import { PageSkeleton } from "@/components/Skeleton";
import { EmptyState, ScreenHeader } from "@/components/ui";
import { tabLabel, type TabKey } from "@/lib/tabs";
import { useIsOwner } from "@/lib/useIsOwner";

/**
 * An owner-only tab's screen (lib/ownerOnlyTabs.ts), for whoever reaches it by its address:
 * the screen for the owner, a plain "not in the beta" for anyone else, and nothing of either
 * until is_owner() answers. The API routes behind it refuse non-owners on their own.
 */
export function OwnerOnly({ tab, back, children }: { tab: TabKey; back: string; children: ReactNode }) {
  const owner = useIsOwner();
  if (owner === null) return <PageSkeleton />;
  if (!owner) {
    return (
      <main className="screen">
        <ScreenHeader title={tabLabel(tab)} back={back} />
        <EmptyState text={`${tabLabel(tab)} isn't part of the beta yet.`} />
      </main>
    );
  }
  return <>{children}</>;
}
