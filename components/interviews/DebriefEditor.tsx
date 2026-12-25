"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FullScreenEditor } from "@/components/Editor";
import { CallbackJob } from "@/components/resume/CallbackJob";
import { callbacksApi, type Callback } from "@/lib/callbacksData";
import { fmtDay } from "@/lib/date";

/**
 * The debrief, full screen. Edits stay local while typing and save on Done or when the
 * app goes to the background, not on every keystroke.
 */
export function DebriefEditor({ row, onDone }: { row: Callback; onDone: () => void }) {
  const [text, setText] = useState(row.debrief);
  const [error, setError] = useState(false);
  const saved = useRef(row.debrief);

  const save = useCallback(async () => {
    if (text === saved.current) return true;
    const res = await callbacksApi.setDebrief(row.id, text);
    if (res.status !== "saved") {
      setError(true);
      return false;
    }
    saved.current = text;
    setError(false);
    return true;
  }, [row.id, text]);

  // iOS fires visibilitychange when switching apps or locking the phone.
  useEffect(() => {
    const onHide = () => document.visibilityState === "hidden" && save();
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [save]);

  return (
    <FullScreenEditor
      className="debrief-editor"
      title={`${row.company}, ${row.kind}`}
      value={text}
      placeholder={`Debrief${row.date ? `, ${fmtDay(row.date)}` : ""}`}
      onChange={setText}
      // Stay in the editor if the save failed, so nothing typed is lost.
      onDone={async () => (await save()) && onDone()}
      right={
        <>
          {error && <span style={{ color: "var(--danger)", fontSize: "var(--t-sm)", alignSelf: "center" }}>Failed</span>}
          <CallbackJob callbackId={row.id} variant="button" />
        </>
      }
    />
  );
}
