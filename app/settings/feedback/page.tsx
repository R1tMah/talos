"use client";

import { useCallback, useEffect, useState } from "react";
import { LoadFailed } from "@/components/LoadFailed";
import { PageSkeleton } from "@/components/Skeleton";
import { EmptyState, ScreenHeader } from "@/components/ui";
import type { Database } from "@/lib/database.types";
import { createClient } from "@/utils/supabase/client";

type Item = Pick<Database["public"]["Tables"]["feedback"]["Row"], "id" | "message" | "path" | "app_version" | "user_agent" | "sender" | "created_at" | "read_at">;

const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/**
 * The owner's feedback inbox: everyone's messages, newest first. RLS shows the owner all of
 * them; anyone else would see only their own and couldn't mark them read, so they get a note.
 */
export default function FeedbackPage() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [notOwner, setNotOwner] = useState(false);
  const [markFailed, setMarkFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    const db = createClient();
    const owner = await db.rpc("is_owner");
    if (owner.error) return setFailed(true);
    if (!owner.data) return setNotOwner(true);
    const { data, error } = await db
      .from("feedback")
      .select("id, message, path, app_version, user_agent, sender, created_at, read_at")
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(500);
    if (error) setFailed(true);
    else setItems(data);
  }, []);
  useEffect(() => void load(), [load]);

  const markRead = async (ids: string[]) => {
    if (!ids.length) return;
    setMarkFailed(false);
    const now = new Date().toISOString();
    const { error } = await createClient().from("feedback").update({ read_at: now }).in("id", ids);
    if (error) return setMarkFailed(true);
    setItems((xs) => xs && xs.map((x) => (ids.includes(x.id) ? { ...x, read_at: now } : x)));
  };

  if (!items) {
    return failed || notOwner ? (
      <main className="screen">
        <ScreenHeader title="Feedback" back="/settings/help" />
        {notOwner ? <p className="muted">Only the owner reads feedback here.</p> : <LoadFailed onRetry={load} />}
      </main>
    ) : (
      <PageSkeleton />
    );
  }

  const unread = items.filter((x) => !x.read_at).map((x) => x.id);
  return (
    <main className="screen">
      <ScreenHeader
        title="Feedback"
        back="/settings/help"
        right={unread.length > 0 ? <button type="button" className="btn btn-sm" onClick={() => markRead(unread)}>Mark all read</button> : undefined}
      />
      {markFailed && <p role="alert" style={{ color: "var(--danger)", fontSize: "var(--t-sm)", margin: 0 }}>Couldn't mark it read.</p>}
      {items.length === 0 ? (
        <div className="card">
          <EmptyState text="No feedback yet." />
        </div>
      ) : (
        <div className="card list">
          {items.map((x) => (
            <div key={x.id} className="row" style={{ flexDirection: "column", alignItems: "stretch", gap: "var(--s-1)", padding: "var(--s-3) var(--s-4)" }}>
              <span style={{ display: "flex", justifyContent: "space-between", gap: "var(--s-2)" }}>
                <span className="row-label" style={{ fontWeight: x.read_at ? undefined : 700 }}>{x.sender ?? "Unknown"}</span>
                <span className="cell-sub num">{when(x.created_at)}</span>
              </span>
              <span style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{x.message}</span>
              <span className="cell-sub" style={{ whiteSpace: "normal", overflowWrap: "anywhere" }}>
                {[x.path, x.app_version && `build ${x.app_version.slice(0, 7)}`, x.user_agent].filter(Boolean).join(" · ")}
              </span>
              {!x.read_at && (
                <button type="button" className="btn btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => markRead([x.id])}>
                  Mark read
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
