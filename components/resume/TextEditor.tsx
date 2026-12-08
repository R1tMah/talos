"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { FullScreenEditor } from "@/components/Editor";
import type { ResumeWrite } from "@/lib/resumeData";

/** A plain-text editor that saves on Done and when the app goes to the background. */
export function TextEditor({
  title, initial, placeholder, save, onDone, left, note,
}: {
  title: string;
  initial: string;
  placeholder: string;
  save: (text: string) => Promise<ResumeWrite>;
  onDone: () => void;
  left?: (set: (t: string) => void) => ReactNode;
  note?: ReactNode;
}) {
  const [text, setText] = useState(initial);
  const [error, setError] = useState(false);
  const saved = useRef(initial);

  const flush = useCallback(async () => {
    if (text === saved.current) return true;
    const res = await save(text);
    if (res.status !== "saved") {
      setError(true);
      return false;
    }
    saved.current = text;
    setError(false);
    return true;
  }, [save, text]);

  useEffect(() => {
    const onHide = () => document.visibilityState === "hidden" && flush();
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [flush]);

  return (
    <FullScreenEditor
      title={title}
      value={text}
      placeholder={placeholder}
      onChange={setText}
      onDone={async () => (await flush()) && onDone()}
      left={left?.(setText)}
      note={note}
      right={error ? <span style={{ color: "var(--danger)", fontSize: "var(--t-sm)", alignSelf: "center" }}>Failed</span> : undefined}
    />
  );
}
