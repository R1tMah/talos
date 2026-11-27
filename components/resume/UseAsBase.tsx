"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { baseSummary, entryLabel } from "@/lib/resumeBank";
import { fmtDay, toISO } from "@/lib/date";
import { baseFromDraft, baseTextOf, latestDraft, sameProposal, type BuilderBank, type Draft, type DraftOwner, type EntryFieldsTex, type StoredDraft } from "@/lib/resumeBuilder";
import { bankApi, loadBank, type TemplateRow } from "@/lib/resumeBankData";
import r from "./resume.module.css";
import s from "./bank.module.css";

export const fieldsLabel = (f: EntryFieldsTex) => entryLabel({ kind: f.kind, title: f.title ?? null, org: f.org ?? null });

/**
 * "Use current resume as base": sets the template's base_selection (bank ids, in the draft's
 * order) and base_text (its plain text, never the header) from a builder draft. A base can only
 * point at bank rows, so text that isn't in the bank (an edit never saved to it, a new bullet)
 * is left out: this lists it and asks first, with Save to bank as the way to keep it.
 */
export function UseAsBase({ template, bank, draft, label = "Use current resume as base" }: {
  template: TemplateRow;
  bank: BuilderBank;
  draft: Draft;
  label?: string;
}) {
  // The confirmation is for one exact proposal: this template, this draft, this bank. Any change
  // to them closes it, so it can never approve leaving out something it didn't list.
  type Proposal = ReturnType<typeof baseFromDraft> & { template: TemplateRow };
  const [confirm, setConfirm] = useState<Proposal | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  useEffect(() => setConfirm(null), [template, draft, bank]);
  useEffect(() => setMessage(null), [template.id, draft]);

  const apply = async (shown: Proposal) => {
    setBusy(true);
    // Built again from the bank as it is now: a bullet removed or edited in another tab since
    // this page loaded must not reach base_text. If the proposal changed, show it again first.
    const fresh = await loadBank();
    if (!fresh) {
      setBusy(false);
      return setMessage({ text: "Failed. Try again.", error: true });
    }
    const p = { ...baseFromDraft(draft, fresh, shown.template.sectionOrder, fieldsLabel), template: shown.template };
    if (!sameProposal(p, shown)) {
      setBusy(false);
      setConfirm(p.leftOut.length ? p : null);
      return setMessage({ text: "The bank changed since this page loaded. Check the base again, then set it.", error: true });
    }
    const res = await bankApi.updateTemplate(p.template, { baseSelection: p.base, baseText: baseTextOf(p.selection, p.template.sectionOrder) });
    setBusy(false);
    setConfirm(null);
    if (res.status === "saved") setMessage({ text: `${p.template.name} base set from this resume.` });
    else if (res.status === "invalid") setMessage({ text: res.detail, error: true });
    else if (res.status === "not_found") setMessage({ text: "That template was removed. Reload the page.", error: true });
    else setMessage({ text: "Failed. Try again.", error: true });
  };

  const start = () => {
    setMessage(null);
    const p = { ...baseFromDraft(draft, bank, template.sectionOrder, fieldsLabel), template };
    if (p.leftOut.length) setConfirm(p);
    else apply(p);
  };

  return (
    <div className={r.section}>
      <div className={s.row}>
        <button type="button" className="btn btn-sm" disabled={busy} onClick={start}>
          {busy ? "Saving…" : label}
        </button>
      </div>
      {confirm && (
        <div className={s.form} role="alertdialog" aria-label="Left out of the base">
          <p className={r.warn} style={{ margin: 0 }}>
            {confirm.leftOut.length === 1 ? "This isn't" : `These ${confirm.leftOut.length} aren't`} in the bank, so the {confirm.template.name} base would leave{" "}
            {confirm.leftOut.length === 1 ? "it" : "them"} out. To keep {confirm.leftOut.length === 1 ? "it" : "them"}, Save to bank first.
          </p>
          <ul className={s.bullets}>
            {confirm.leftOut.map((x, i) => (
              <li key={i} className={s.bullet}>
                <p className={s.bulletBody}>
                  <span className="faint">{x.kind === "entry" ? "Removed bank entry" : x.where}: </span>
                  {x.text}
                </p>
              </li>
            ))}
          </ul>
          <div className={s.row}>
            <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={() => apply(confirm)}>
              Set base without {confirm.leftOut.length === 1 ? "it" : "them"}
            </button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setConfirm(null)}>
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
export function BaseFromBuilder({ t, bank }: { t: TemplateRow; bank: BuilderBank }) {
  const [latest, setLatest] = useState<(StoredDraft & { owner: DraftOwner }) | null | undefined>(undefined);
  useEffect(() => {
    try {
      setLatest(latestDraft(localStorage, t.id));
    } catch {
      setLatest(null);
    }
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
          <UseAsBase template={t} bank={bank} draft={latest.draft} />
        </>
      ) : (
        <p style={{ margin: 0 }}>Open Tailor resume on an application to build one, then use it as the base from there or here.</p>
      )}
    </div>
  );
}
