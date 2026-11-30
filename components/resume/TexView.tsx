"use client";

import { useEffect, useRef, useState } from "react";
import { snapshotTex } from "@/lib/resumeBuilderData";
import b from "./builder.module.css";
import r from "./resume.module.css";

/**
 * View .tex: a saved snapshot's LaTeX, full screen, as plain text (a read-only text box, never
 * HTML), with Copy. If the clipboard is blocked, the text is selected to copy by hand.
 */
export function TexView({ id, name, onClose }: { id: string; name: string; onClose: () => void }) {
  const [tex, setTex] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState<"yes" | "blocked" | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    let live = true;
    snapshotTex(id).then((t) => {
      if (!live) return;
      if (t == null) setFailed(true);
      else setTex(t);
    });
    return () => {
      live = false;
    };
  }, [id]);

  const copy = () => {
    if (tex == null) return;
    const write = navigator.clipboard?.writeText?.(tex);
    const blocked = () => {
      setCopied("blocked");
      box.current?.focus();
      box.current?.select();
    };
    if (!write) return blocked();
    write.then(() => {
      setCopied("yes");
      setTimeout(() => setCopied(null), 2000);
    }, blocked);
  };

  return (
    <div className="editor" role="dialog" aria-modal aria-label={`${name} .tex`}>
      <div className="editor-bar">
        <div style={{ minWidth: 88, display: "flex" }}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            Close
          </button>
        </div>
        <span className="editor-title">{name}.tex</span>
        <div style={{ minWidth: 88, display: "flex", justifyContent: "flex-end" }}>
          <button type="button" className="btn btn-ghost btn-sm" style={{ color: "var(--accent)", fontWeight: 600 }} disabled={tex == null} onClick={copy}>
            {copied === "yes" ? "Copied" : "Copy"}
          </button>
        </div>
      </div>
      {copied === "blocked" && <p className={r.note} style={{ textAlign: "center" }}>The clipboard is blocked here. The text is selected; copy it from there.</p>}
      {failed ? (
        <p className={r.error} role="alert" style={{ textAlign: "center" }}>
          Couldn&apos;t load the .tex.
        </p>
      ) : tex == null ? (
        <p className={r.note} style={{ textAlign: "center" }}>
          Loading…
        </p>
      ) : (
        <textarea ref={box} className={b.texView} readOnly value={tex} spellCheck={false} aria-label=".tex source" />
      )}
    </div>
  );
}
