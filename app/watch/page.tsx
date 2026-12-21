"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FLAGS } from "@/lib/flags";
import { useEffect, useState } from "react";
import { Sheet } from "@/components/FormSheet";
import { IconChevron, IconList } from "@/components/Icons";
import { PageSkeleton } from "@/components/Skeleton";
import { Fab } from "@/components/ui";
import { DeleteSourceSheet } from "@/components/watch/DeleteSourceSheet";
import { KIND_LABELS, SourceForm } from "@/components/watch/SourceForm";
import { newSource } from "@/components/watch/newSource";
import { SourceRows } from "@/components/watch/SourceRows";
import { WatchCard } from "@/components/watch/Views";
import { useFreshCalendars, useWatchSources, watchApi } from "@/lib/watch/data";
import { fmtHHMM } from "@/lib/watch/schedule";
import { watchOrder } from "@/lib/watch/watchOrder";
import { useArchivedTabs } from "@/lib/archivedTabs";
import { showToast } from "@/lib/undo";
import { logicalToday } from "@/lib/date";
import { dueToday, useCurriculums } from "@/lib/learning/data";
import type { WatchKind } from "@/lib/watch/types";
import { addableKinds } from "@/lib/watch/addableKinds";
import { WATCH_ABOUT } from "@/lib/watch/WATCH_ABOUT";
import { userTimezone } from "@/lib/watch/userTimezone";
import { tabShown } from "@/lib/tabShown";
import { useIsOwner } from "@/lib/useIsOwner";
import { useWatchOn } from "@/lib/watch/useWatchOn";
import { createClient } from "@/utils/supabase/client";

/**
 * Watch: the outside information the user chose, read-only. Each card shows what the last
 * refresh stored (trains are live); tap a card's name for the full view and its settings.
 */
export default function WatchPage() {
  const { data, failed, reload } = useWatchSources();
  useFreshCalendars(data, reload);
  const learning = useCurriculums();
  const { archived } = useArchivedTabs();
  const owner = useIsOwner();
  const watchOn = useWatchOn().on;
  const router = useRouter();
  const [adding, setAdding] = useState<WatchKind | "pick" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [listing, setListing] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // What the last delete or hide did, said inside the What's on Watch sheet (the app's toast sits under it).
  const [done, setDone] = useState<string | null>(null);
  // Settings' timezone, the fallback for a new source when the device doesn't say (userTimezone).
  const [settingsTz, setSettingsTz] = useState<string | null>(null);
  useEffect(() => {
    createClient().from("settings").select("timezone").maybeSingle().then(({ data }) => setSettingsTz(data?.timezone ?? null));
  }, []);
  // Re-render each minute so the order switches when a block of the day starts.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);

  // Back from Google sign-in while adding a calendar (?add=calendar&google=…): reopen the form.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const g = q.get("google");
    if (!g) return;
    window.history.replaceState(null, "", window.location.pathname);
    if (g === "connected") {
      if (q.get("add") === "calendar") setAdding("calendar");
    } else setNotice(g === "denied" ? "Google sign-in was cancelled." : "Google sign-in failed. Try again.");
  }, []);

  // Until is_owner() answers, neither order is shown: the owner's routine order isn't
  // flashed at anyone else, nor the plain one at the owner.
  if (!data || owner === null) {
    return failed ? (
      <main className="screen">
        <h1 className="visually-hidden">Watch</h1>
        <p role="alert" className="muted">
          Failed.{" "}
          <button type="button" className="btn btn-sm" onClick={reload}>
            Retry
          </button>
        </p>
      </main>
    ) : (
      <PageSkeleton />
    );
  }

  const { cards: shown, block } = watchOrder(data.filter((s) => s.enabled), now, owner);
  // Today's Learning lessons go above everything; each one leaves once it's finished.
  const lessons = learning.rows && tabShown("learning", archived, owner) ? dueToday(learning.rows, logicalToday(now)) : [];
  const hidden = data.filter((s) => !s.enabled);
  // Calendar is the owner's alone in the beta, even when ?add=calendar reopens its form.
  const adder = adding && adding !== "pick" && (adding !== "calendar" || owner) ? newSource(adding, userTimezone(settingsTz)) : null;
  const asked = deleting ? data.find((s) => s.id === deleting) : undefined;

  const settle = async (ok: boolean, said: string, failed: string) => {
    setDeleting(null);
    setNotice(ok ? null : failed);
    if (ok && listing) setDone(said);
    else if (ok) showToast({ text: said });
    await reload();
    setBusy(false);
  };

  return (
    <main className="screen">
      <h1 className="visually-hidden">Watch</h1>
      {/* The only way into the list, so it outlives the header that used to hold it. */}
      {data.length > 0 && (
        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <button type="button" className="icon-btn" aria-label="What's on Watch" onClick={() => setListing(true)}>
            <IconList />
          </button>
        </div>
      )}
      {watchOn === false && (
        <p className="muted">
          Watch is off, so it&apos;s not in the bottom bar. Everything you added is kept.{" "}
          <Link href="/settings/watch" className="btn btn-sm">Turn on</Link>
        </p>
      )}
      {!FLAGS.watchPolling && data.length > 0 && (
        <p className="muted">Updates when you ask: open one and tap Refresh.</p>
      )}
      <Fab onClick={() => setAdding("pick")} label="Add to Watch" />
      {block && (
        <p className="faint watch-block">
          {block.name}
          {block.until && ` · until ${fmtHHMM(block.until)}`}
        </p>
      )}
      {notice && <p role="alert" className="watch-fallback">{notice}</p>}
      {lessons.map(({ curriculum, module }) => (
        <Link key={module.id} href={`/tabs/learning/lesson/${module.id}`} className="card pad learn-today">
          <div>
            <span className="label">Learning{module.date && module.date < logicalToday(now) ? " · catch up" : " · today"}</span>
            <div className="cell-main">{curriculum.title ?? curriculum.topic} · Module {curriculum.modules.indexOf(module) + 1}: {module.title}</div>
          </div>
          <IconChevron />
        </Link>
      ))}
      {shown.map((s) => <WatchCard key={s.id} s={s} onChanged={reload} />)}
      {!shown.length && (
        <p className="muted">{data.length ? "Everything here is hidden. Add something with +, or show one again from Hidden." : `${WATCH_ABOUT.what} Add the first with +.`}</p>
      )}

      {hidden.length > 0 && (
        <details className="card archived-acc">
          <summary>
            <span className="label">Hidden ({hidden.length})</span>
            <IconChevron />
          </summary>
          <SourceRows sources={hidden} busy={busy} onDelete={setDeleting} />
        </details>
      )}

      {/* Asking replaces the What's on Watch sheet rather than stacking on it; Cancel goes back to it. */}
      {asked ? (
        <DeleteSourceSheet
          source={asked}
          busy={busy}
          onCancel={() => setDeleting(null)}
          onHide={async () => {
            setBusy(true);
            await settle(await watchApi.hide(asked.id), `Hid ${asked.title}.`, `Couldn't hide ${asked.title}. Try again.`);
          }}
          onDelete={async () => {
            setBusy(true);
            await settle(await watchApi.remove(asked.id), `Deleted ${asked.title}.`, `Couldn't delete ${asked.title}. Try again.`);
          }}
        />
      ) : listing && (
        <Sheet title="What's on Watch" onClose={() => {
          setListing(false);
          setDone(null);
        }}>
          {notice && <p role="alert" className="watch-fallback">{notice}</p>}
          {done && !notice && <p role="status" className="faint">{done}</p>}
          {[{ label: "Shown", sources: shown }, { label: "Hidden", sources: hidden }].map((g) => g.sources.length > 0 && (
            <div key={g.label}>
              <div className="group-head label">{g.label}</div>
              <div className="card list">
                <SourceRows sources={g.sources} busy={busy} onDelete={setDeleting} />
              </div>
            </div>
          ))}
        </Sheet>
      )}

      {adding === "pick" && (
        <Sheet title="Add to Watch" onClose={() => setAdding(null)}>
          <div className="card list">
            {addableKinds({ owner, applicationsArchived: archived?.has("applications") ?? true }).map((k) => (
              <button key={k} type="button" className="row" onClick={() => setAdding(k)}>
                <span className="row-label">{KIND_LABELS[k]}</span>
                <IconChevron />
              </button>
            ))}
          </div>
        </Sheet>
      )}
      {adding && adding !== "pick" && adder && (
        <SourceForm
          source={adder}
          onClose={() => setAdding(null)}
          onSubmit={async (v) => {
            const kind = adding;
            setAdding(null);
            const position = Math.max(0, ...data.map((s) => s.position)) + 1;
            const id = await watchApi.create(kind, v.title, v.config, v.everyMinutes, position);
            if (!id) return setNotice("Failed to add.");
            if (kind !== "transit") await watchApi.refresh(id);
            router.push(`/watch/${id}`);
          }}
        />
      )}
    </main>
  );
}
