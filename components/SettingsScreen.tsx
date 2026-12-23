"use client";

import { useState, type ReactNode } from "react";
import { PageSkeleton } from "@/components/Skeleton";
import { ScreenHeader } from "@/components/ui";
import { useSettings, type SettingsData, type SettingsResult } from "@/lib/settingsData";

interface SettingsScreenContext {
  data: SettingsData;
  run: (write: Promise<SettingsResult>, ok: string) => Promise<void>;
  close: () => void;
  notice: { text: string; ok: boolean } | null;
}

/** Shared wrapper for Settings sub-pages backed by useSettings(): loading, Retry, and save notices. */
export function SettingsScreen({
  title,
  back = "/settings",
  children,
  onBeforeSave,
  directory,
}: {
  title: string;
  back?: string;
  onBeforeSave?: () => void;
  directory?: (data: SettingsData | null) => ReactNode;
  children: (ctx: SettingsScreenContext) => ReactNode;
}) {
  const { data, failed, reload } = useSettings();
  const [notice, setNotice] = useState<{ text: string; ok: boolean } | null>(null);

  const run = async (write: Promise<SettingsResult>, ok: string) => {
    onBeforeSave?.();
    setNotice(null);
    const r = await write;
    if (r.status === "saved") setNotice({ text: ok, ok: true });
    else if (r.status === "invalid") setNotice({ text: r.detail, ok: false });
    else if (r.status !== "unchanged") setNotice({ text: "Failed", ok: false });
    await reload();
  };

  if (!data) {
    return failed || directory ? (
      <main className="screen">
        <ScreenHeader title={title} back={back} />
        {directory?.(null)}
        {failed && <p role="alert" className="muted">
          Failed.{" "}
          <button type="button" className="btn btn-sm" onClick={reload}>
            Retry
          </button>
        </p>}
      </main>
    ) : (
      <PageSkeleton />
    );
  }

  return (
    <main className="screen">
      <ScreenHeader title={title} back={back} />
      {directory?.(data)}
      {notice && (
        <p role={notice.ok ? "status" : "alert"} style={{ color: notice.ok ? "var(--text-2)" : "var(--danger)", fontSize: "var(--t-sm)", margin: 0 }}>
          {notice.text}
        </p>
      )}
      {children({ data, run, close: () => onBeforeSave?.(), notice })}
    </main>
  );
}
