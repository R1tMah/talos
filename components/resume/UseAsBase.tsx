"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { baseSummary, entryLabel, type BaseSelection } from "@/lib/resumeBank";
import { fmtDay, toISO } from "@/lib/date";
import { resumeHref } from "@/lib/resumeTab";
import { tailorHref } from "@/lib/tailorHref";
import { baseFromDraft, baseTextOf, latestDraft, sameProposal, type Draft, type EntryFieldsTex, type JobOwner, type LeftOut, type StoredDraft } from "@/lib/resumeBuilder";
import { copyLatexBlockers, type CopyBlocker } from "@/lib/resumeTex/index";
import { bankApi, loadBank, type Bank, type TemplateRow } from "@/lib/resumeBankData";
import { baseChange } from "@/lib/baseChange";
import { baseChangeText } from "@/lib/baseChangeText";
import { saveAsNewBase } from "@/lib/saveAsNewBase";
import { dataChanged, revertAll, showToast, undo } from "@/lib/undo";
import { createClient } from "@/utils/supabase/client";
import r from "./resume.module.css";
import s from "./bank.module.css";

export const fieldsLabel = (f: EntryFieldsTex) => entryLabel({ kind: f.kind, title: f.title ?? null, org: f.org ?? null });

/** The Resume Base tracker, open on one template. */
export const baseHref = (templateId: string) => resumeHref("base", templateId);

type Proposal = ReturnType<typeof baseFromDraft> & { template: TemplateRow; draft: Draft; blockers: CopyBlocker[]; bank: Bank };

/** What a Save as base wrote: the draft it came from, the template as it was read, the new base, and the bank it was built from. */
export interface BaseSaved {
  draft: Draft;
  template: TemplateRow;
  base: BaseSelection;
  bank: Bank;
  leftOut: number;
}

function LeftOutList({ items, lead }: { items: LeftOut[]; lead: (n: number) => string }) {
  if (!items.length) return null;
  return (
    <>
      <p className={r.warn} style={{ margin: 0 }}>
        {lead(items.length)}
      </p>
      <ul className={s.bullets}>
        {items.map((x, i) => (
          <li key={i} className={s.bullet}>
            <p className={s.bulletBody}>
              <span className="faint">{x.kind === "entry" ? "Removed bank entry" : x.where}: </span>
              {x.text}
            </p>
          </li>
        ))}
      </ul>
    </>
  );
}

/**
 * The two explicit ways to keep a draft as a base, never automatic:
 * - mode "update": Update <base>. Sets the template's base_selection (bank ids, in the draft's
 *   order) and base_text (its plain text, never the header) in place, after a confirm that says
 *   what's added and removed against the current base. Undo restores it.
 * - mode "new": Save as a new base…. Asks for a name, then add_resume_template copies the current
 *   template (LaTeX, sections; a key of its own) and its base is set from the draft. The current
 *   base is untouched; one Undo takes back both writes.
 * A base can only point at bank rows, so text that isn't in the bank (an edit never saved to it,
 * a new bullet) is left out, and listed first, with Save to bank as the way to keep it.
 *
 * One rule: a proposal is always built from a fresh read of the bank and the template, always
 * shown before it's written, and written only if a second fresh read at Confirm still gives the
 * same proposal (else the new one is shown instead). A proposal belongs to the template and draft
 * it was built for: any change to either, even while a read is still in flight, discards it.
 */
export function UseAsBase({ template, draft, label, mode = "update", onSaved, onNew }: {
  template: Pick<TemplateRow, "id" | "name">;
  draft: Draft;
  label?: string;
  mode?: "update" | "new";
  /** Called once Update base wrote the base (the Base section rebuilds its draft from it). */
  onSaved?: (saved: BaseSaved) => void;
  /** Called once Save as a new base made one, with its id and name (to offer switching to it). */
  onNew?: (templateId: string, name: string) => void;
}) {
  const [confirm, setConfirm] = useState<Proposal | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  // Bumped whenever the template or draft changes; a read that started before is ignored.
  const generation = useRef(0);
  useEffect(() => {
    generation.current += 1;
    setConfirm(null);
    setMessage(null);
    setBusy(false);
  }, [template.id, draft]);

  /** The proposal from the bank and template as they are now, or a message saying why not. */
  const propose = async (): Promise<Proposal | string | null> => {
    const mine = generation.current;
    const fresh = await loadBank();
    if (mine !== generation.current) return null;
    if (!fresh) return "Failed. Try again.";
    const t = fresh.templates.find((x) => x.id === template.id);
    if (!t) return "That template was removed. Reload the page.";
    const p = baseFromDraft(draft, fresh, t.sectionOrder, fieldsLabel);
    // What Copy LaTeX would refuse on the new base (a raw bank bullet with unbalanced braces, an
    // unsafe link): such a base can't be set, since every new job would start blocked.
    return { ...p, template: t, draft, bank: fresh, blockers: copyLatexBlockers(p.selection, t.sectionOrder) };
  };

  const start = async () => {
    setMessage(null);
    if (mode === "new" && !name.trim()) return setMessage({ text: "Give the new base a name.", error: true });
    setBusy(true);
    const p = await propose();
    if (p === null) return;
    setBusy(false);
    if (typeof p === "string") return setMessage({ text: p, error: true });
    setConfirm(p);
  };

  const apply = async (shown: Proposal) => {
    if (shown.template.id !== template.id || shown.draft !== draft) return setConfirm(null);
    setBusy(true);
    const p = await propose();
    if (p === null) return;
    if (typeof p === "string") {
      setBusy(false);
      return setMessage({ text: p, error: true });
    }
    if (p.blockers.length) {
      setBusy(false);
      return setConfirm(p);
    }
    if (!sameProposal(p, shown)) {
      setBusy(false);
      setConfirm(p);
      return setMessage({ text: "The bank or the template changed since this was shown. Check it again.", error: true });
    }
    if (mode === "new") return applyNew(p);
    const res = await bankApi.updateTemplate(p.template, { baseSelection: p.base, baseText: baseTextOf(p.selection, p.template.sectionOrder) });
    setBusy(false);
    setConfirm(null);
    if (res.status === "saved") {
      setMessage({ text: `${p.template.name} base updated from this draft.` });
      onSaved?.({ draft: p.draft, template: p.template, base: p.base, bank: p.bank, leftOut: p.leftOut.length });
    } else if (res.status === "invalid") setMessage({ text: res.detail, error: true });
    else if (res.status === "not_found") setMessage({ text: "That template was removed. Reload the page.", error: true });
    else setMessage({ text: "Failed. Try again.", error: true });
  };

  const applyNew = async (p: Proposal) => {
    const res = await saveAsNewBase(createClient(), p.template.id, name, p.base, baseTextOf(p.selection, p.template.sectionOrder));
    setBusy(false);
    setConfirm(null);
    if (res.status === "saved" || res.status === "partial") {
      const named = name.trim();
      // Newest first, so the base is unset before the copy goes.
      const ids = [...res.actionIds].reverse();
      const run = ids.length > 1 ? () => void revertAll(ids, ids[0], `new base ${named}`) : ids[0] ? () => void undo(ids[0]) : undefined;
      showToast({ text: `Saved: new base ${named}`, action: run ? { label: "Undo", run } : undefined });
      dataChanged();
      setNaming(false);
      setName("");
      if (res.status === "partial") {
        setMessage({ text: `${named} was added as a copy of ${p.template.name}, but its base couldn't be set from this draft. Open it and use Update ${named}.`, error: true });
      } else {
        setMessage({ text: `${named} saved as a new base. ${p.template.name} didn't change.` });
      }
      onNew?.(res.templateId, named);
    } else if (res.status === "invalid") setMessage({ text: res.detail, error: true });
    else if (res.status === "not_found") setMessage({ text: "That template was removed. Reload the page.", error: true });
    else setMessage({ text: "Failed. Try again.", error: true });
  };

  const counts = confirm ? confirm.base.entries.reduce((n, e) => n + e.bullet_ids.length, 0) : 0;
  const target = mode === "new" ? name.trim() : confirm?.template.name;
  return (
    <div className={r.section}>
      {mode === "new" && naming && !confirm ? (
        <form className={s.form} onSubmit={(e) => (e.preventDefault(), void start())} aria-label="Name the new base">
          <label className="field">
            <span className="label">New base name</span>
            <input className="input" autoFocus value={name} maxLength={100} placeholder="e.g. ICU nursing" onChange={(e) => setName(e.target.value)} />
          </label>
          <p className={r.note} style={{ margin: 0 }}>
            A copy of {template.name}&apos;s LaTeX and sections, with this draft as its base. {template.name} stays as it is.
          </p>
          <div className={s.row}>
            <button type="submit" className="btn btn-sm btn-primary" disabled={busy || !name.trim()}>
              {busy ? "Checking…" : "Next"}
            </button>
            <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => (setNaming(false), setMessage(null))}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <div className={s.row}>
          <button type="button" className="btn btn-sm" disabled={busy || !!confirm} onClick={mode === "new" ? () => (setNaming(true), setMessage(null)) : start}>
            {busy ? "Checking…" : (label ?? (mode === "new" ? "Save as a new base…" : `Update ${template.name}`))}
          </button>
        </div>
      )}
      {confirm && (
        <div className={s.form} role="alertdialog" aria-label={mode === "new" ? `Save ${target} as a new base` : `Update the ${confirm.template.name} base`}>
          {mode === "update" && (
            <p className={r.note} style={{ margin: 0 }}>
              {baseChangeText(baseChange(confirm.template.baseSelection, confirm.base))}
            </p>
          )}
          <p className={r.note} style={{ margin: 0 }}>
            {mode === "new" ? `The new ${target} base will be` : `The ${confirm.template.name} base becomes`} {confirm.base.entries.length} {confirm.base.entries.length === 1 ? "entry" : "entries"}, {counts}{" "}
            {counts === 1 ? "bullet" : "bullets"} and {confirm.base.skill_lines.length} skill {confirm.base.skill_lines.length === 1 ? "line" : "lines"}, in this order.
            {mode === "update" && " Every new Tailor resume starts from it; versions already saved with an application never change."}
          </p>
          <LeftOutList
            items={confirm.leftOut.filter((x) => x.kind !== "section")}
            lead={(n) => `${n === 1 ? "This isn't" : `These ${n} aren't`} in the bank, so the base leaves ${n === 1 ? "it" : "them"} out. To keep ${n === 1 ? "it" : "them"}, Save to bank first.`}
          />
          <LeftOutList
            items={confirm.leftOut.filter((x) => x.kind === "section")}
            lead={(n) => `The ${confirm.template.name} template has no section for ${n === 1 ? "this entry" : "these entries"}, so the base leaves ${n === 1 ? "it" : "them"} out. To keep ${n === 1 ? "it" : "them"}, add the section to the template in the bank.`}
          />
          {confirm.blockers.length > 0 && (
            <>
              <p className={r.error} role="alert" style={{ margin: 0 }}>
                This base would block Copy LaTeX on every new job, so it can&apos;t be set. Fix these in the bank (or swap them out here) first:
              </p>
              <ul className={s.bullets}>
                {confirm.blockers.map((x, i) => (
                  <li key={i} className={s.bullet}>
                    <p className={s.bulletBody}>
                      <span className="faint">{fieldsLabel(confirm.selection.entries[x.entryIndex] ?? { kind: "experience" })}: </span>
                      {x.message}
                    </p>
                  </li>
                ))}
              </ul>
            </>
          )}
          <details>
            <summary className={r.note}>The base resume&apos;s text for Copy as prompt</summary>
            <p className={s.bulletBody} aria-label="Base resume text">
              {baseTextOf(confirm.selection, confirm.template.sectionOrder)}
            </p>
          </details>
          <div className={s.row}>
            <button type="button" className="btn btn-sm btn-primary" disabled={busy || confirm.blockers.length > 0} onClick={() => apply(confirm)}>
              {busy
                ? "Saving…"
                : mode === "new"
                  ? confirm.leftOut.length ? `Save ${target} without ${confirm.leftOut.length === 1 ? "it" : "them"}` : `Save ${target}`
                  : confirm.leftOut.length ? `Update base without ${confirm.leftOut.length === 1 ? "it" : "them"}` : "Update base"}
            </button>
            <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => setConfirm(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {message && (
        <p className={message.error ? r.error : r.note} role={message.error ? "alert" : "status"}>
          {message.text}
        </p>
      )}
    </div>
  );
}

/**
 * The Templates section's base slot: what the base holds, and a link to the Base section,
 * where the base itself is edited and saved.
 */
export function BaseLink({ t }: { t: TemplateRow }) {
  return (
    <div className={s.slot}>
      <p style={{ margin: 0 }}>
        Base resume: {baseSummary(t.baseSelection)}. <Link href={baseHref(t.id)}>Edit the {t.name} base</Link>
      </p>
    </div>
  );
}

/**
 * The Base section's slot for the newest Tailor resume draft of this template on this device:
 * Start from it copies that draft into the Base section (nothing is saved until Save as base).
 * Drafts never leave the device, so on another device there's nothing here.
 */
export function LatestTailorDraft({ t, unsaved, onUse }: {
  t: Pick<TemplateRow, "id" | "name">;
  /** The Base section's draft has changes Save as base hasn't written: Start from it asks first. */
  unsaved: boolean;
  onUse: (draft: Draft) => void;
}) {
  const [latest, setLatest] = useState<(StoredDraft & { owner: JobOwner }) | null | undefined>(undefined);
  const [asking, setAsking] = useState(false);
  // Read again whenever another tab saves a draft (the builder autosaves), so Start from it
  // always takes the draft as it is now.
  useEffect(() => {
    const read = () => {
      let next: (StoredDraft & { owner: JobOwner }) | null = null;
      try {
        next = latestDraft(localStorage, t.id);
      } catch {}
      setLatest((cur) => (cur && next && JSON.stringify(cur) === JSON.stringify(next) ? cur : next));
    };
    read();
    window.addEventListener("storage", read);
    window.addEventListener("focus", read);
    return () => {
      window.removeEventListener("storage", read);
      window.removeEventListener("focus", read);
    };
  }, [t.id]);
  useEffect(() => setAsking(false), [latest, t.id]);
  if (!latest) return null;
  const use = () => {
    setAsking(false);
    onUse(latest.draft);
  };
  return (
    <div className={r.section}>
      <p className={r.note} style={{ margin: 0 }}>
        Newest Tailor resume: the {t.name} draft for {latest.company || "an application"}, edited {fmtDay(toISO(new Date(latest.draft.updatedAt)))} (
        <Link href={tailorHref(latest.owner)}>open it</Link>).
      </p>
      {asking ? (
        <div className={s.form} role="alertdialog" aria-label="Replace this draft">
          <p className={r.warn} style={{ margin: 0 }}>
            This replaces the draft here, whose changes aren&apos;t saved as the base.
          </p>
          <div className={s.row}>
            <button type="button" className="btn btn-sm btn-primary" onClick={use}>
              Replace
            </button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setAsking(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className={s.row}>
          <button type="button" className="btn btn-sm" onClick={() => (unsaved ? setAsking(true) : use())}>
            Start from it
          </button>
        </div>
      )}
    </div>
  );
}
