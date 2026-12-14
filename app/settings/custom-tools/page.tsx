"use client";

import { useCallback, useEffect, useState } from "react";
import { ScreenHeader } from "@/components/ui";
import type { Database } from "@/lib/database.types";
import { createClient } from "@/utils/supabase/client";

type Version = Database["public"]["Tables"]["custom_tools"]["Row"];
type Out = { status?: string; detail?: string } | null;

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

const STATUS: Record<string, string> = { live: "Live", proposed: "Waiting for you", retired: "Retired", rejected: "Rejected" };

const pre = { whiteSpace: "pre-wrap", wordBreak: "break-word", fontSize: "var(--t-xs)", margin: "var(--s-2) 0 0" } as const;

/**
 * Settings > Custom tools: the connector tools Claude proposed (lib/connector/toolBuilder.ts).
 * Nothing Claude writes runs until it's enabled here, so this page shows the SQL in full.
 * Enabling an older version is the rollback; turning a tool off retires its live version.
 */
export default function CustomToolsPage() {
  const [rows, setRows] = useState<Version[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; ok: boolean } | null>(null);

  const load = useCallback(async () => {
    setFailed(false);
    const { data, error } = await createClient().from("custom_tools").select("*").order("name").order("version", { ascending: false });
    if (error) setFailed(true);
    else setRows(data ?? []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const act = async (call: () => PromiseLike<{ data: unknown; error: unknown }>, done: string) => {
    setBusy(true);
    setNotice(null);
    const { data, error } = await call();
    const out = data as Out;
    setNotice(error || out?.status !== "saved" ? { text: out?.detail ? `Failed: ${out.detail}` : "Failed.", ok: false } : { text: done, ok: true });
    setBusy(false);
    await load();
  };

  const enable = (v: Version) => {
    const rollback = v.status === "retired";
    const ask = rollback
      ? `Go back to ${v.name} version ${v.version}?`
      : `Enable ${v.name} version ${v.version}? Its SQL runs with read and write access to all your TALOS data whenever Claude calls it.`;
    if (!window.confirm(ask)) return;
    act(() => createClient().rpc("apply_custom_tool", { p_id: v.id }), `${v.name} version ${v.version} is live. It shows up in Claude's next conversation.`);
  };
  const reject = (v: Version) => act(() => createClient().rpc("reject_custom_tool", { p_id: v.id }), "Rejected.");
  const turnOff = (name: string) => {
    if (!window.confirm(`Turn off ${name}? Claude stops seeing it; you can enable a version again later.`)) return;
    act(() => createClient().rpc("turn_off_custom_tool", { p_name: name }), `${name} is off.`);
  };

  const byName = new Map<string, Version[]>();
  for (const r of rows ?? []) byName.set(r.name, [...(byName.get(r.name) ?? []), r]);

  return (
    <main className="screen">
      <ScreenHeader title="Custom tools" back="/settings/app" />

      <p className="faint" style={{ fontSize: "var(--t-sm)", margin: "0 var(--s-4)" }}>
        Tools Claude wrote for the TALOS connector when you asked for something it couldn&rsquo;t do. A new tool or version does
        nothing until you enable it here, so read its SQL first: once live, it can read and change any of your TALOS data.
      </p>

      {notice && (
        <p role={notice.ok ? "status" : "alert"} style={{ color: notice.ok ? "var(--text-2)" : "var(--danger)", fontSize: "var(--t-sm)", margin: 0 }}>
          {notice.text}
        </p>
      )}

      {failed ? (
        <p role="alert" className="muted">
          Failed.{" "}
          <button type="button" className="btn btn-sm" onClick={load}>
            Retry
          </button>
        </p>
      ) : rows?.length === 0 ? (
        <p className="muted" style={{ margin: "0 var(--s-4)" }}>
          None yet. Ask Claude for a TALOS tool and it will show up here.
        </p>
      ) : (
        [...byName].map(([name, versions]) => {
          const live = versions.find((v) => v.status === "live");
          return (
            <section key={name}>
              <span className="label group-title">
                {name}
                {live ? ` · live: version ${live.version}` : " · off"}
              </span>
              <div className="card list">
                {versions.map((v) => (
                  <div key={v.id} className="row" style={{ flexDirection: "column", alignItems: "stretch" }}>
                    <span className="row-label">
                      Version {v.version} · {STATUS[v.status] ?? v.status} · {v.read_only ? "Read only" : "Writes data"}
                      <span className="cell-sub" style={{ display: "block" }}>
                        {v.title} · Proposed {when(v.created_at)}
                        {v.decided_at && ` · Changed ${when(v.decided_at)}`}
                      </span>
                    </span>
                    {v.why && <p className="faint" style={{ fontSize: "var(--t-sm)", margin: "var(--s-2) 0 0" }}>You asked: &ldquo;{v.why}&rdquo;</p>}
                    <details open={v.status === "proposed"}>
                      <summary className="cell-sub">Description, arguments and SQL</summary>
                      <p style={{ fontSize: "var(--t-sm)" }}>{v.description}</p>
                      <pre style={pre}>{JSON.stringify(v.input_schema, null, 2)}</pre>
                      <pre style={pre}>{v.body}</pre>
                    </details>
                    <div style={{ display: "flex", gap: "var(--s-2)", marginTop: "var(--s-2)" }}>
                      {v.status === "proposed" && (
                        <>
                          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => enable(v)}>
                            Enable
                          </button>
                          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => reject(v)}>
                            Reject
                          </button>
                        </>
                      )}
                      {v.status === "retired" && (
                        <button type="button" className="btn btn-sm" disabled={busy} onClick={() => enable(v)}>
                          Go back to this version
                        </button>
                      )}
                      {v.status === "live" && (
                        <button type="button" className="btn btn-sm" disabled={busy} onClick={() => turnOff(name)}>
                          Turn off
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          );
        })
      )}
    </main>
  );
}
