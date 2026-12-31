"use client";

import { GithubCommitsScreen } from "@/components/github/GithubCommitsScreen";
import { PageSkeleton } from "@/components/Skeleton";
import { EmptyState, ScreenHeader } from "@/components/ui";
import { useIsOwner } from "@/lib/useIsOwner";

/** The owner's own commits, opened from Settings > Talos. /api/github refuses anyone else itself. */
export default function Page() {
  const owner = useIsOwner();
  if (owner === null) return <PageSkeleton />;
  if (!owner) {
    return (
      <main className="screen">
        <ScreenHeader title="GitHub commits" back="/settings/app" />
        <EmptyState text="GitHub commits isn’t part of the beta." />
      </main>
    );
  }
  return <GithubCommitsScreen />;
}
