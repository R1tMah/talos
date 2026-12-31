"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useMemo } from "react";
import { LoadFailed } from "@/components/LoadFailed";
import { SeasonRecap } from "@/components/SeasonRecap";
import { PageSkeleton } from "@/components/Skeleton";
import { ScreenHeader } from "@/components/ui";
import { realRecapActions } from "@/lib/seasonEnd/realRecapActions";
import { useSeasons } from "@/lib/seasonsData";

/**
 * The end-of-season recap. `?season=<id>` looks back at that season; without it, the current one
 * (Home opens it so when the current season has ended, and the email links here). `?from=seasons`
 * sends Not now back to Seasons rather than Home.
 */
export default function SeasonRecapPage({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const params = use(searchParams);
  const router = useRouter();
  const { rows, failed, reload } = useSeasons();
  const actions = useMemo(() => realRecapActions((path) => router.replace(path)), [router]);
  const back = params.from === "seasons" ? "/tabs/long-term" : "/tabs";

  if (!rows) {
    return failed ? (
      <main className="screen">
        <ScreenHeader title="Look back" back={back} />
        <LoadFailed message="Couldn’t load your seasons." onRetry={reload} />
      </main>
    ) : <PageSkeleton />;
  }
  const season = typeof params.season === "string" ? rows.find((s) => s.id === params.season) : rows[0];
  if (!season) {
    return (
      <main className="screen">
        <ScreenHeader title="Look back" back={back} />
        <div className="card pad">
          <p style={{ marginTop: 0 }}>{rows.length ? "This season isn’t here any more." : "No seasons yet."}</p>
          <Link className="btn" href="/tabs/long-term">Open Seasons</Link>
        </div>
      </main>
    );
  }
  return <SeasonRecap season={season} current={season.id === rows[0].id} actions={actions} back={back} backWhat="go back" />;
}
