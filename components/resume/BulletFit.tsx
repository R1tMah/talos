"use client";

// A bullet's estimated line fit in the template's font (lib/bulletFit). As a flag it shows
// only on bullets that probably wrap or nearly do; live, under a bullet being typed, it always
// says how much of the line is used. Both open "how many lines did it take in Overleaf?",
// whose answer calibrates the template's line width for every bullet. "still" is the flag
// alone, for inside a button (a bank picker's options).

import { useContext, useMemo, useState } from "react";
import { calibrate } from "@/lib/bulletFit/calibrate";
import { lineFit } from "@/lib/bulletFit/lineFit";
import { bankApi } from "@/lib/resumeBankData";
import { showToast } from "@/lib/undo";
import { BulletFitContext } from "./BulletFitContext";
import f from "./fit.module.css";

const linesText = (n: number) => (n === 1 ? "1 line" : `${n} lines`);

export function BulletFit({ bullet, mode = "flag" }: { bullet: { body: string; format: string }; mode?: "flag" | "live" | "still" }) {
  const target = useContext(BulletFitContext);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const fit = useMemo(() => (target && bullet.body.trim() ? lineFit({ body: bullet.body, format: bullet.format }, target.layout) : null), [target, bullet.body, bullet.format]);
  if (!target || !fit || (mode !== "live" && fit.level === "ok")) return null;
  const { template, layout } = target;

  const answer = async (lines: number) => {
    setBusy(true);
    const res = await bankApi.setLineFit(template, calibrate(template.lineFit, bullet, layout, lines));
    setBusy(false);
    if (res.status !== "saved") return showToast({ text: res.status === "invalid" ? res.detail : "Failed. Try again.", tone: "error" });
    setOpen(false);
  };
  const reset = async () => {
    setBusy(true);
    const res = await bankApi.setLineFit(template, null);
    setBusy(false);
    if (res.status !== "saved") showToast({ text: "Failed. Try again.", tone: "error" });
  };

  const tone = fit.level === "over" ? f.over : fit.level === "near" ? f.near : f.ok;
  const panel = open && (
    <div className={f.panel} role="group" aria-label="Lines in Overleaf">
      <span>In Overleaf it took</span>
      {fit.choices.map((n) => (
        <button key={n} type="button" className="btn btn-sm" disabled={busy} onClick={() => answer(n)}>
          {linesText(n)}
        </button>
      ))}
      <p className={f.hint}>
        Your answer corrects the {template.name} template&apos;s line width ({layout.lineWidth.toFixed(1)}pt), so every bullet&apos;s estimate follows.
        {template.lineFit && (
          <>
            {" "}
            <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={reset}>
              Reset to the preamble&apos;s {layout.preambleWidth.toFixed(1)}pt
            </button>
          </>
        )}
      </p>
    </div>
  );

  if (mode === "still") {
    return (
      <span className={`tag ${tone}`} title={fit.detail}>
        {fit.label}
      </span>
    );
  }
  if (mode === "live") {
    return (
      <div role="status">
        <p className={`${f.live} ${tone}`}>
          <span>{fit.detail}</span>
          <button type="button" className="btn btn-sm btn-ghost" aria-expanded={open} onClick={() => setOpen(!open)}>
            Wrong?
          </button>
        </p>
        {panel}
      </div>
    );
  }
  return (
    <span className={f.wrap}>
      <button type="button" className={`tag ${f.flag} ${tone}`} title={fit.detail} aria-expanded={open} onClick={() => setOpen(!open)}>
        {fit.label}
      </button>
      {open && (
        <>
          <span className={f.hint}>{fit.detail}</span>
          {panel}
        </>
      )}
    </span>
  );
}
