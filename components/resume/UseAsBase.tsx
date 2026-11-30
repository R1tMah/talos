"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { baseSummary, entryLabel } from "@/lib/resumeBank";
import { fmtDay, toISO } from "@/lib/date";
import { baseFromDraft, baseTextOf, latestDraft, sameProposal, type Draft, type DraftOwner, type EntryFieldsTex, type LeftOut, type StoredDraft } from "@/lib/resumeBuilder";
import { copyLatexBlockers, type CopyBlocker } from "@/lib/resumeTex/index";
import { bankApi, loadBank, type TemplateRow } from "@/lib/resumeBankData";
import r from "./resume.module.css";
import s from "./bank.module.css";

export const fieldsLabel = (f: EntryFieldsTex) => entryLabel({ kind: f.kind, title: f.title ?? null, org: f.org ?? null });

type Proposal = ReturnType<typeof baseFromDraft> & { template: TemplateRow; draft: Draft; blockers: CopyBlocker[] };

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
 * "Use current resume as base": sets the template's base_selection (bank ids, in the draft's
 * order) and base_text (its plain text, never the header) from a builder draft. A base can only
 * point at bank rows, so text that isn't in the bank (an edit never saved to it, a new bullet)
 * is left out, and listed first, with Save to bank as the way to keep it.
 *
 * One rule: a proposal is always built from a fresh read of the bank and the template, always
 * shown before it's written, and written only if a second fresh read at Confirm still gives the
 * same proposal (else the new one is shown instead). A proposal belongs to the template and draft
 * it was built for: any change to either, even while a read is still in flight, discards it.
 */
export function UseAsBase({ template, draft, label = "Use current resume as base" }: {
  template: Pick<TemplateRow, "id" | "name">;
  draft: Draft;
  label?: string;
}) {
  const [confirm, setConfirm] = useState<Proposal | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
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
    return { ...p, template: t, draft, blockers: copyLatexBlockers(p.selection, t.sectionOrder) };
  };

  const start = async () => {
    setMessage(null);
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
    const res = await bankApi.updateTemplate(p.template, { baseSelection: p.base, baseText: baseTextOf(p.selection, p.template.sectionOrder) });
    setBusy(false);
    setConfirm(null);
    if (res.status === "saved") setMessage({ text: `${p.template.name} base set from this resume.` });
    else if (res.status === "invalid") setMessage({ text: res.detail, error: true });
    else if (res.status === "not_found") setMessage({ text: "That template was removed. Reload the page.", error: true });
    else setMessage({ text: "Failed. Try again.", error: true });
  };

  const counts = confirm ? confirm.base.entries.reduce((n, e) => n + e.bullet_ids.length, 0) : 0;
  return (
    <div className={r.section}>
      <div className={s.row}>
        <button type="button" className="btn btn-sm" disabled={busy || !!confirm} onClick={start}>
          {busy ? "Checking…" : label}
        </button>
      </div>
      {confirm && (
        <div className={s.form} role="alertdialog" aria-label={`Set the ${confirm.template.name} base`}>
          <p className={r.note} style={{ margin: 0 }}>
            The {confirm.template.name} base becomes {confirm.base.entries.length} {confirm.base.entries.length === 1 ? "entry" : "entries"}, {counts}{" "}
            {counts === 1 ? "bullet" : "bullets"} and {confirm.base.skill_lines.length} skill {confirm.base.skill_lines.length === 1 ? "line" : "lines"}, in this order.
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
              {busy ? "Saving…" : confirm.leftOut.length ? `Set base without ${confirm.leftOut.length === 1 ? "it" : "them"}` : "Set base"}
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
 * The bank screen's template slot: the newest builder draft for this template on this device
 * (the "current resume"), with Use current resume as base. Drafts never leave the device, so
 * on another device this says to open the builder.
 */
export function BaseFromBuilder({ t }: { t: TemplateRow }) {
  const [latest, setLatest] = useState<(StoredDraft & { owner: DraftOwner }) | null | undefined>(undefined);
  // Read again whenever another tab saves a draft (the builder autosaves), so a proposal shown
  // here is always for the draft as it is now; a newer draft closes it (UseAsBase's rule).
  useEffect(() => {
    const read = () => {
      let next: (StoredDraft & { owner: DraftOwner }) | null = null;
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
  const href = latest ? (latest.owner.kind === "application" ? `/tabs/applications/${latest.owner.id}/resume` : `/tabs/applications/to-apply/${latest.owner.id}/resume`) : null;
  return (
    <div className={s.slot}>
      <p style={{ margin: 0 }}>Base resume: {baseSummary(t.baseSelection)}.</p>
      {latest === undefined ? null : latest ? (
        <>
          <p style={{ margin: 0 }}>
            Current resume: the {t.name} draft for {latest.company || "an application"} in the builder, edited{" "}
            {fmtDay(toISO(new Date(latest.draft.updatedAt)))}
            {href && (
              <>
                {" "}
                (<Link href={href}>open it</Link>)
              </>
            )}
            .
          </p>
          <UseAsBase template={t} draft={latest.draft} />
        </>
      ) : (
        <p style={{ margin: 0 }}>Open Tailor resume on an application to build one, then use it as the base from there or here.</p>
      )}
    </div>
  );
}
