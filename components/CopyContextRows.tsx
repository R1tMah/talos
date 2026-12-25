"use client";

import { useState } from "react";
import { buildAppContext } from "@/lib/buildAppContext";
import { copyPromise } from "@/lib/copyPromise";
import { useIsOwner } from "@/lib/useIsOwner";

type Part = "users" | "all";

/** Settings > Data: Copy user context and Copy app context, the owner's only. */
export function CopyContextRows() {
  const owner = useIsOwner();
  const [copying, setCopying] = useState<{ part: Part; label: "Copying…" | "Copied" | "Failed" } | null>(null);
  if (!owner) return null;

  const copy = async (part: Part) => {
    setCopying({ part, label: "Copying…" });
    try {
      await copyPromise(buildAppContext(part));
      setCopying({ part, label: "Copied" });
    } catch {
      setCopying({ part, label: "Failed" });
    }
    setTimeout(() => setCopying(null), 2000);
  };

  const row = (part: Part, label: string, value: string) => {
    const status = copying?.part === part ? copying.label : "";
    return (
      <button type="button" className="row" onClick={() => copy(part)}>
        <span className="row-label">{label}</span>
        <span className="row-value" style={{ color: status === "Failed" ? "var(--danger)" : status ? "var(--accent)" : undefined }}>
          {status || value}
        </span>
      </button>
    );
  };

  return (
    <>
      {row("users", "Copy user context", "What beta users see")}
      {row("all", "Copy app context", "General + Technical + docs")}
    </>
  );
}
