"use client";

import { useEffect, useRef, useState } from "react";
import { Sheet } from "./FormSheet";
import { IconCamera } from "./Icons";
import { LabelCameraInput } from "./LabelCameraInput";
import { fmtNum } from "@/lib/date";
import type { LabelResult } from "@/lib/labelScan/labelResult";
import { servingTotals } from "@/lib/labelScan/servingTotals";
import { shrinkPhoto } from "@/lib/labelScan/shrinkPhoto";

/** What the owner confirmed: per-serving values, as edited, and how many servings. */
export interface LabelLog {
  name: string;
  servingSize: string;
  calories: number;
  protein_g: number;
  carbs_g?: number | null;
  fat_g?: number | null;
  servings: number;
  date: string;
  save: boolean;
}

type Phase = { kind: "reading" } | { kind: "failed"; message: string } | { kind: "confirm" };

const COULDNT_READ = "Couldn't read a label. Try again, closer and flatter.";
const g = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/**
 * A label photo read by the model, then every value shown to confirm and edit. Nothing is
 * logged until the owner taps Log; the photo itself never leaves this sheet but for the read.
 */
export function LabelScanSheet({ file, initialDate, onClose, onLog, onByHand }: {
  file: File;
  initialDate: string;
  onClose: () => void;
  onLog: (l: LabelLog) => void;
  onByHand: () => void;
}) {
  const [photo, setPhoto] = useState<File>(file);
  const [thumb, setThumb] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: "reading" });
  const [v, setV] = useState({ name: "", serving: "", cal: "", p: "", carbs: "", fat: "", servings: "1", date: initialDate, save: false });
  const [error, setError] = useState<string | null>(null);

  // The photo being read: a reply for any other (a retake since) is dropped. Also keeps
  // Strict Mode's second effect run from paying for a second read of the same photo.
  const reading = useRef<File | null>(null);

  useEffect(() => {
    if (reading.current === photo) return;
    reading.current = photo;
    const stale = () => reading.current !== photo;
    void (async () => {
      setPhase({ kind: "reading" });
      setError(null);
      let out: LabelResult;
      try {
        const small = await shrinkPhoto(photo);
        if (stale()) return;
        setThumb(URL.createObjectURL(small));
        const form = new FormData();
        form.set("photo", small, "label.jpg");
        const res = await fetch("/api/nutrition/label", { method: "POST", body: form });
        out = (await res.json()) as LabelResult;
      } catch {
        out = { status: "error", message: "Couldn't send the photo. Check the connection and try again." };
      }
      if (stale()) return;
      if (out.status === "read") {
        const r = out.reading;
        setV((x) => ({ ...x, name: r.name, serving: r.serving_size, cal: String(r.calories), p: String(r.protein_g), carbs: String(r.carbs_g ?? ""), fat: String(r.fat_g ?? ""), servings: "1" }));
        setPhase({ kind: "confirm" });
      } else setPhase({ kind: "failed", message: out.status === "error" ? out.message : COULDNT_READ });
    })();
  }, [photo]);

  useEffect(() => () => void (thumb && URL.revokeObjectURL(thumb)), [thumb]);

  const num = (s: string) => (s.trim() === "" ? NaN : Number(s));
  const per = { calories: num(v.cal), protein_g: num(v.p), carbs_g: v.carbs.trim() ? num(v.carbs) : null, fat_g: v.fat.trim() ? num(v.fat) : null };
  const servings = num(v.servings);
  const valid = Number.isFinite(per.calories) && Number.isFinite(per.protein_g) && Number.isFinite(servings);
  const totals = valid ? servingTotals(per, servings) : null;
  const step = (d: number) => {
    const n = Number.isFinite(servings) ? servings : 1;
    setV({ ...v, servings: String(Math.max(0.5, +(n + d).toFixed(2))) });
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const problem = !v.name.trim() ? "Give the food a name."
      : !Number.isFinite(per.calories) || !Number.isFinite(per.protein_g) ? "Calories and protein must be numbers."
      : [per.carbs_g, per.fat_g].some((n) => n != null && (!Number.isFinite(n) || n < 0)) ? "Carbs and fat must be nonnegative numbers or left blank."
      : per.calories < 0 || per.protein_g < 0 ? "Values can't be negative."
      : !Number.isFinite(servings) || servings <= 0 ? "Servings must be more than 0."
      : !v.date ? "Date is required." : null;
    setError(problem);
    if (problem) return;
    onLog({
      name: v.name.trim(), servingSize: v.serving.trim() || "1 serving", calories: Math.round(per.calories), protein_g: per.protein_g,
      carbs_g: per.carbs_g, fat_g: per.fat_g,
      servings, date: v.date, save: v.save,
    });
  };

  const retake = (
    <LabelCameraInput className="btn" label="Retake" onPhoto={(f) => setPhoto(f)}>
      <IconCamera size={16} /> Retake
    </LabelCameraInput>
  );
  const thumbnail = thumb && <img src={thumb} alt="The label photo" className="label-thumb" />;

  if (phase.kind !== "confirm") {
    return (
      <Sheet title="Scan a label" onClose={onClose}>
        <div className="label-scan-head">
          {thumbnail}
          {phase.kind === "reading" ? (
            <p className="muted" role="status" style={{ margin: 0 }}>Reading the label…</p>
          ) : (
            <p role="alert" style={{ margin: 0 }}>{phase.message}</p>
          )}
        </div>
        {phase.kind === "failed" && (
          <div className="sheet-actions">
            <button type="button" className="btn" onClick={onByHand}>Enter by hand</button>
            {retake}
          </div>
        )}
      </Sheet>
    );
  }

  return (
    <Sheet title="Confirm label" onClose={onClose}>
      <form onSubmit={submit}>
        <div className="label-scan-head">
          {thumbnail}
          <p className="muted" style={{ margin: 0, fontSize: "var(--t-sm)" }}>Check the numbers against the label. They&apos;re per serving.</p>
        </div>
        <div className="form">
          <label className="field full">
            <span className="label">Food</span>
            <input className="input" value={v.name} placeholder="What is it?" onChange={(e) => setV({ ...v, name: e.target.value })} />
          </label>
          <label className="field full">
            <span className="label">One serving is</span>
            <input className="input" value={v.serving} placeholder="1 bar (68 g)" onChange={(e) => setV({ ...v, serving: e.target.value })} />
          </label>
          <label className="field">
            <span className="label">Calories per serving</span>
            <input className="input num" inputMode="decimal" value={v.cal} onChange={(e) => setV({ ...v, cal: e.target.value })} />
          </label>
          <label className="field">
            <span className="label">Protein (g) per serving</span>
            <input className="input num" inputMode="decimal" value={v.p} onChange={(e) => setV({ ...v, p: e.target.value })} />
          </label>
          {(["carbs", "fat"] as const).map((key) => (
            <label className="field" key={key}>
              <span className="label">{key === "carbs" ? "Carbs" : "Fat"} (g) per serving</span>
              <input className="input num" inputMode="decimal" value={v[key]} onChange={(e) => setV({ ...v, [key]: e.target.value })} />
            </label>
          ))}
          <div className="field">
            <span className="label">Servings</span>
            <span className="stepper" role="group" aria-label="servings">
              <button type="button" className="btn btn-sm" aria-label="Fewer servings" onClick={() => step(-0.5)}>−</button>
              <input
                className="input num stepper-input"
                inputMode="decimal"
                aria-label="Servings"
                value={v.servings}
                onChange={(e) => setV({ ...v, servings: e.target.value })}
              />
              <button type="button" className="btn btn-sm" aria-label="More servings" onClick={() => step(0.5)}>+</button>
            </span>
          </div>
          <label className="field">
            <span className="label">Date</span>
            <input className="input num" type="date" value={v.date} onChange={(e) => setV({ ...v, date: e.target.value })} />
          </label>
          <div className="field full">
            <span className="label">Save to my foods</span>
            <span className="toggle">
              <span className="muted">{v.save ? "Yes" : "No"}</span>
              <button type="button" role="switch" className="switch" aria-label="Save to my foods" aria-checked={v.save} onClick={() => setV({ ...v, save: !v.save })} />
            </span>
          </div>
        </div>
        <div className="totals-line num" style={{ marginTop: "var(--s-2)" }}>
          <span className="muted">Logs</span>
          <span>{totals ? `${fmtNum(totals.calories)} cal · ${g(totals.protein_g)} g` : "–"}</span>
        </div>
        {error && (
          <p role="alert" style={{ color: "var(--danger)", fontSize: "var(--t-sm)", margin: "var(--s-3) 0 0" }}>{error}</p>
        )}
        <div className="sheet-actions">
          {retake}
          <button type="submit" className="btn btn-primary">Log</button>
        </div>
      </form>
    </Sheet>
  );
}
