"use client";

// The builder (laptop layout): pick a base, retype the bullets you want to change, pull in an
// entry from the bank, then Copy LaTeX. The working draft lives on this device only; Copy
// LaTeX is the one server write (plus Save to bank and Use current resume as base, which you
// tap for). Everything is shown as plain text; nothing is set as HTML. No model is called.
//
// The same builder runs in base mode (BaseBuilder, the Resume tab's Base section): owner kind
// 'base', no job. It edits a template's base resume, saves it with Save as base, and its Copy
// LaTeX copies without saving a snapshot; Copy as prompt and the job header are left out.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PageSkeleton } from "@/components/Skeleton";
import { MarkApplied } from "@/components/MarkApplied";
import { ScreenHeader, Segmented } from "@/components/ui";
import { BANK_TAGS, bulletWarnings, entryLabel, toggleTag, type BankBulletRow, type BankEntryRow } from "@/lib/resumeBank";
import {
  addEntry,
  adoptDraft,
  bankBulletFor,
  baseCopyToast,
  baseState,
  bulletEdited,
  canSaveToBank,
  copyToast,
  countText,
  counts,
  draftFromBase,
  draftKey,
  editorFinish,
  editorStart,
  entryNeighbour,
  isJobOwner,
  moveEntry,
  newKey,
  readStoredDraft,
  sectionGroups,
  skillEdited,
  templateTag,
  toggleMode,
  toSelection,
  type BuilderTemplate,
  type BulletText,
  type Draft,
  type DraftBullet,
  type DraftEntry,
  type DraftOwner,
  type EditorMode,
  type JobOwner,
} from "@/lib/resumeBuilder";
import { bankBullet, carryReminderDrafts, forgetBaseDraft, lastPick, loadDraft, rememberPick, saveSnapshot, storeDraft } from "@/lib/resumeBuilderData";
import { bankApi, useResumeBank, type Bank } from "@/lib/resumeBankData";
import { useJobTarget, type JobTarget } from "@/lib/resumeData";
import { copyLatexBlockers, generate, latexToPlain, resolveSection, type CopyBlocker } from "@/lib/resumeTex/index";
import { dataChanged, showToast, undo } from "@/lib/undo";
import { fitTarget } from "@/lib/bulletFit/fitTarget";
import { BulletFit } from "./BulletFit";
import { BulletFitContext } from "./BulletFitContext";
import { CopyPrompt } from "./CopyPrompt";
import { fieldsLabel, LatestTailorDraft, UseAsBase, type BaseSaved } from "./UseAsBase";
import b from "./builder.module.css";
import { jobHref } from "@/lib/jobHref";
import { resumeHref } from "@/lib/resumeTab";
import k from "./bank.module.css";
import r from "./resume.module.css";

/** Recruiting › Resume's sections. */
const BANK_HREF = resumeHref("bank");
const TEMPLATES_HREF = resumeHref("templates");

/** A bullet's text for reading: plain as typed; raw shown as plain when it converts, else as written. */
function readable(x: BulletText): { text: string; raw: boolean } {
  if (x.format === "plain") return { text: x.body, raw: false };
  const p = latexToPlain(x.body);
  return p.ok ? { text: p.plain, raw: false } : { text: x.body, raw: true };
}

function BulletLine({ x }: { x: BulletText }) {
  const t = readable(x);
  return <span className={t.raw ? b.raw : undefined}>{t.text}</span>;
}

// ---- Bullet editor --------------------------------------------------------------------------

/** Full-screen editor on the plain text, with a Raw LaTeX toggle. Done keeps the edit. */
function BulletEditor({ title, before, onDone, onCancel }: {
  title: string;
  before: BulletText | null;
  onDone: (next: BulletText | null) => void;
  onCancel: () => void;
}) {
  const start = useMemo(() => editorStart(before ?? { body: "", format: "plain" }), [before]);
  const [mode, setMode] = useState<EditorMode>(start.mode);
  const [text, setText] = useState(start.text);
  const [refusal, setRefusal] = useState<string | null>(start.refusal);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => ref.current?.focus(), []);
  const warnings = bulletWarnings(text, mode === "raw" ? "latex" : "plain");

  const toggle = () => {
    const t = toggleMode(mode, text);
    if (!t.ok) return setRefusal(`Plain text isn't available: ${t.reason}`);
    setRefusal(null);
    setMode(t.mode);
    setText(t.text);
  };

  return (
    <div className="editor" role="dialog" aria-modal aria-label={title}>
      <div className="editor-bar" style={{ maxWidth: 760 }}>
        <div style={{ minWidth: 88, display: "flex" }}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>
            Cancel
          </button>
        </div>
        <span className="editor-title">{title}</span>
        <div style={{ minWidth: 88, display: "flex", justifyContent: "flex-end", gap: 4 }}>
          <button type="button" className={`btn btn-sm btn-ghost ${k.toggle}`} aria-pressed={mode === "raw"} onClick={toggle}>
            Raw LaTeX
          </button>
          <button type="button" className="btn btn-ghost btn-sm" style={{ color: "var(--accent)", fontWeight: 600 }} onClick={() => onDone(editorFinish(before, mode, text))}>
            Done
          </button>
        </div>
      </div>
      <div className={`${b.editorBody} ${mode === "raw" ? b.mono : ""}`} style={{ display: "flex" }}>
        {(refusal || warnings.length > 0) && (
          <div className={b.editorNotes}>
            {refusal && (
              <p className={r.warn} role="status" style={{ margin: 0 }}>
                {refusal}
              </p>
            )}
            {warnings.map((w, i) => (
              <p key={i} className={r.warn} role="status" style={{ margin: 0 }}>
                {w.message}
              </p>
            ))}
          </div>
        )}
        <textarea
          ref={ref}
          className="editor-text"
          style={{ flex: 1, width: "100%", border: 0, outline: "none", resize: "none", background: "transparent", padding: "var(--s-4) var(--gutter)", fontSize: mode === "raw" ? 14 : 17, lineHeight: 1.6 }}
          value={text}
          placeholder={mode === "raw" ? "Raw LaTeX, output as written" : "Type the bullet as plain text"}
          onChange={(e) => setText(e.target.value)}
          spellCheck={mode === "plain"}
          aria-label={mode === "raw" ? "Raw LaTeX" : "Plain text"}
        />
        <div className={b.editorNotes} style={{ paddingBottom: "var(--s-3)" }}>
          <BulletFit bullet={{ body: text, format: mode === "raw" ? "latex" : "plain" }} mode="live" />
        </div>
      </div>
    </div>
  );
}

// ---- Save to bank -----------------------------------------------------------------------------

/** Which entry (this one by default) and which tags. Inserts a new bullet; never overwrites. */
function SaveToBank({ bullet, entryId, bank, tag, onSaved, onClose }: {
  bullet: BulletText;
  entryId: string;
  bank: Bank;
  tag: string | null;
  /** The bank row now holding this text: its id and text (the bank's own, for a match that differed only in spacing). */
  onSaved: (row: { id: string; entryId: string; body: string; format: string }, submitted: BulletText) => void;
  onClose: () => void;
}) {
  const choices = bank.entries.filter((e) => e.kind !== "education");
  const [target, setTarget] = useState(choices.some((e) => e.id === entryId) ? entryId : (choices[0]?.id ?? ""));
  const [tags, setTags] = useState<string[]>(tag ? [tag] : []);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  // The bank's version when it matched with different spacing: offered, never applied silently
  // (in raw LaTeX a moved line break can change what a % comments out).
  const [stored, setStored] = useState<BankBulletRow | null>(null);
  const save = async () => {
    setBusy(true);
    const submitted = { body: bullet.body, format: bullet.format };
    const res = await bankApi.saveBullet(target, submitted.body, submitted.format, tags, "bank");
    setBusy(false);
    if (res.status === "saved") {
      if (res.id) onSaved({ id: res.id, entryId: target, body: submitted.body, format: submitted.format }, submitted);
      onClose();
    } else if (res.status === "exists") {
      // The server matched with whitespace collapsed. Read the row it matched (the cached bank
      // may predate it), and reload the bank so the builder sees it too.
      dataChanged();
      const row = res.id ? await bankBullet(res.id) : null;
      if (row && row.body === submitted.body && row.format === submitted.format) {
        onSaved({ id: row.id, entryId: row.entry_id, body: row.body, format: row.format }, submitted);
        setMessage({ text: "That's already in the bank under that entry. Nothing was added." });
      } else if (row && row.entry_id === entryId) {
        setStored(row);
        setMessage({ text: "The bank already has this bullet under that entry with different spacing. Nothing was added." });
      } else {
        setMessage({ text: "That's already in the bank under that entry. Nothing was added." });
      }
    } else if (res.status === "invalid") setMessage({ text: res.detail, error: true });
    else if (res.status === "not_found") setMessage({ text: "That entry was removed from the bank. Pick another.", error: true });
    else setMessage({ text: "Failed. Try again.", error: true });
  };
  return (
    <div className={k.form} role="group" aria-label="Save to bank">
      <label className="field">
        <span className="label">Entry</span>
        <select className="input" value={target} onChange={(e) => setTarget(e.target.value)}>
          {choices.map((e) => (
            <option key={e.id} value={e.id}>
              {entryLabel(e)}
            </option>
          ))}
        </select>
      </label>
      <div className={k.row} role="group" aria-label="Tags">
        {BANK_TAGS.map((t) => (
          <button key={t.tag} type="button" className={`btn btn-sm ${k.toggle}`} aria-pressed={tags.includes(t.tag)} onClick={() => setTags(toggleTag(tags, t.tag))}>
            {t.label}
          </button>
        ))}
      </div>
      {message && (
        <p className={message.error ? r.error : r.note} role={message.error ? "alert" : "status"}>
          {message.text}
        </p>
      )}
      {stored && (
        <>
          <p className={`${k.bulletBody} ${stored.format === "latex" ? b.raw : ""}`}>{stored.body}</p>
          <div className={k.row}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                onSaved({ id: stored.id, entryId: stored.entry_id, body: stored.body, format: stored.format }, { body: bullet.body, format: bullet.format });
                onClose();
              }}
            >
              Use the bank&apos;s version
            </button>
          </div>
        </>
      )}
      <div className={k.row}>
        <button type="button" className="btn btn-sm btn-primary" disabled={busy || !target} onClick={save}>
          {busy ? "Saving…" : "Save to bank"}
        </button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={onClose}>
          {message && !message.error ? "Close" : "Cancel"}
        </button>
      </div>
    </div>
  );
}

// ---- Entry and bullet cards ---------------------------------------------------------------------

type Open = { kind: "swap" | "save"; key: string } | { kind: "add"; key: string } | null;

function BulletCard({ entry, bullet, bank, tag, problems, open, setOpen, edit, change }: {
  entry: DraftEntry;
  bullet: DraftBullet;
  bank: Bank;
  tag: string | null;
  problems: string[];
  open: Open;
  setOpen: (o: Open) => void;
  edit: () => void;
  /** Updates this bullet from its latest version (null removes it). */
  change: (f: (b: DraftBullet) => DraftBullet | null) => void;
}) {
  const edited = bulletEdited(bullet);
  const saveable = canSaveToBank(bullet, entry.entryId, bank);
  const current = bankBulletFor(bullet, entry.entryId, bank);
  const others = bank.bullets.filter((x) => x.entry_id === entry.entryId && x.id !== current?.id);
  const swapOpen = open?.kind === "swap" && open.key === bullet.key;
  const saveOpen = open?.kind === "save" && open.key === bullet.key;
  return (
    <li className={k.bullet} style={{ flexDirection: "column", alignItems: "stretch" }}>
      <div style={{ display: "flex", gap: "var(--s-2)", alignItems: "flex-start" }}>
        <p className={b.bulletText}>
          <BulletLine x={bullet} />
          {edited && <span className={b.badge}>{bullet.origin ? "edited" : "added"}</span>}
        </p>
        <BulletFit bullet={bullet} />
        <span className={b.bulletTools}>
          <button type="button" className="btn btn-sm btn-ghost" onClick={edit}>
            Edit
          </button>
          <button type="button" className="btn btn-sm btn-ghost" aria-expanded={swapOpen} onClick={() => setOpen(swapOpen ? null : { kind: "swap", key: bullet.key })}>
            Swap version
          </button>
          {bullet.origin && edited && (
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => change((x) => (x.origin ? { ...x, body: x.origin.body, format: x.origin.format, bankId: x.origin.bankId } : x))}>
              Reset to base
            </button>
          )}
          {saveable && (
            <button type="button" className="btn btn-sm" aria-expanded={saveOpen} onClick={() => setOpen(saveOpen ? null : { kind: "save", key: bullet.key })}>
              Save to bank
            </button>
          )}
          <button type="button" className="btn btn-sm btn-ghost" aria-label="Remove bullet" onClick={() => change(() => null)}>
            Remove
          </button>
        </span>
      </div>
      {problems.map((p, i) => (
        <p key={i} className={b.problem} role="alert">
          {p}
        </p>
      ))}
      {swapOpen && (
        <div className={b.picker} role="listbox" aria-label="Other versions">
          {others.length === 0 ? (
            <p className={r.note} style={{ padding: "var(--s-2) var(--s-3)", margin: 0 }}>
              No other versions under this entry in the bank.
            </p>
          ) : (
            others.map((o) => (
              <button
                key={o.id}
                type="button"
                className={b.pick}
                onClick={() => (change((x) => ({ ...x, body: o.body, format: o.format === "latex" ? "latex" : "plain", bankId: o.id })), setOpen(null))}
              >
                <BulletLine x={{ body: o.body, format: o.format === "latex" ? "latex" : "plain" }} />
                <span className={b.pickMeta}>
                  <BulletFit bullet={o} mode="still" /> {o.tags.map((t) => BANK_TAGS.find((x) => x.tag === t)?.label ?? t).join(", ") || "untagged"}
                </span>
              </button>
            ))
          )}
        </div>
      )}
      {saveOpen && (
        <SaveToBank
          bullet={bullet}
          entryId={entry.entryId}
          bank={bank}
          tag={tag}
          onSaved={(row, submitted) => {
            // Applied to the bullet as it is now, and only if it still has the text that was saved.
            if (row.entryId !== entry.entryId) return;
            change((x) =>
              x.body === submitted.body && x.format === submitted.format ? { ...x, body: row.body, format: row.format === "latex" ? "latex" : "plain", bankId: row.id } : x,
            );
          }}
          onClose={() => setOpen(null)}
        />
      )}
    </li>
  );
}

function EntryCard({ entry, canUp, canDown, bank, tag, blockers, open, setOpen, update, move, remove, editBullet }: {
  entry: DraftEntry;
  canUp: boolean;
  canDown: boolean;
  bank: Bank;
  tag: string | null;
  blockers: CopyBlocker[];
  open: Open;
  setOpen: (o: Open) => void;
  /** Updates this entry from its latest version. */
  update: (f: (e: DraftEntry) => DraftEntry) => void;
  move: (dir: -1 | 1) => void;
  remove: () => void;
  editBullet: (bulletKey: string | null) => void;
}) {
  const row = bank.entries.find((x) => x.id === entry.entryId);
  const f = row ? { kind: row.kind, title: row.title, org: row.org } : { kind: entry.fields.kind, title: entry.fields.title ?? null, org: entry.fields.org ?? null };
  const dates = row ? row.dates_text : entry.fields.datesText;
  const tech = row ? row.tech : entry.fields.tech;
  const addOpen = open?.kind === "add" && open.key === entry.key;
  const unused = bank.bullets.filter((x) => x.entry_id === entry.entryId && !entry.bullets.some((y) => bankBulletFor(y, entry.entryId, bank)?.id === x.id));
  const entryProblems = blockers.filter((x) => x.bulletIndex === null).map((x) => x.message);
  const setBullet = (key: string, f: (b: DraftBullet) => DraftBullet | null) =>
    update((e) => ({ ...e, bullets: e.bullets.flatMap((x) => (x.key === key ? (f(x) ?? []) : [x])) }));
  const isEdu = entry.fields.kind === "education";

  return (
    <div className={`card ${k.entry}`} aria-label={entryLabel(f)}>
      <div className={k.entryHead}>
        <div>
          <div className={k.entryTitle}>{entryLabel(f)}</div>
          <div className={k.entryMeta}>
            {[entry.fields.kind === "project" ? tech : null, dates].filter(Boolean).join(" · ")}
            {!row && " · removed from the bank (its saved copy is used)"}
          </div>
        </div>
        <span className={k.row}>
          <button type="button" className="btn btn-sm btn-ghost" aria-label={`Move ${entryLabel(f)} up`} disabled={!canUp} onClick={() => move(-1)}>
            Up
          </button>
          <button type="button" className="btn btn-sm btn-ghost" aria-label={`Move ${entryLabel(f)} down`} disabled={!canDown} onClick={() => move(1)}>
            Down
          </button>
          <button type="button" className="btn btn-sm btn-ghost" aria-label={`Remove ${entryLabel(f)} from this resume`} onClick={remove}>
            Remove
          </button>
        </span>
      </div>
      {entryProblems.map((p, i) => (
        <p key={i} className={b.problem} role="alert">
          {p}
        </p>
      ))}
      {isEdu ? (
        <p className={r.note} style={{ margin: 0 }}>
          The Education block, output as stored in the bank.
        </p>
      ) : (
        <>
          <ul className={k.bullets}>
            {entry.bullets.map((x, i) => (
              <BulletCard
                key={x.key}
                entry={entry}
                bullet={x}
                bank={bank}
                tag={tag}
                problems={blockers.filter((p) => p.bulletIndex === i).map((p) => p.message)}
                open={open}
                setOpen={setOpen}
                edit={() => editBullet(x.key)}
                change={(f) => setBullet(x.key, f)}
              />
            ))}
          </ul>
          <div className={k.row}>
            <button type="button" className="btn btn-sm btn-ghost" aria-expanded={addOpen} onClick={() => setOpen(addOpen ? null : { kind: "add", key: entry.key })}>
              Add from bank
            </button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => editBullet(null)}>
              New bullet
            </button>
          </div>
          {addOpen && (
            <div className={b.picker} role="listbox" aria-label="Bank bullets">
              {unused.length === 0 ? (
                <p className={r.note} style={{ padding: "var(--s-2) var(--s-3)", margin: 0 }}>
                  Every bank bullet under this entry is already here.
                </p>
              ) : (
                unused.map((o: BankBulletRow) => (
                  <button
                    key={o.id}
                    type="button"
                    className={b.pick}
                    onClick={() =>
                      update((e) => ({ ...e, bullets: [...e.bullets, { key: newKey("b"), body: o.body, format: o.format === "latex" ? "latex" : "plain", bankId: o.id, origin: null }] }))
                    }
                  >
                    <BulletLine x={{ body: o.body, format: o.format === "latex" ? "latex" : "plain" }} />
                    <span className={b.pickMeta}>
                      <BulletFit bullet={o} mode="still" /> {o.tags.map((t) => BANK_TAGS.find((x) => x.tag === t)?.label ?? t).join(", ") || "untagged"}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ---- Side panel: search the bank ------------------------------------------------------------------

function matches(e: BankEntryRow, bullets: BankBulletRow[], q: string): boolean {
  const n = q.trim().toLowerCase();
  if (!n) return true;
  const fields = [e.title, e.org, e.tech, e.dates_text].filter(Boolean).join(" ").toLowerCase();
  return fields.includes(n) || bullets.some((x) => x.entry_id === e.id && x.body.toLowerCase().includes(n));
}

function BankSearch({ bank, draft, tag, add }: { bank: Bank; draft: Draft; tag: string | null; add: (e: BankEntryRow) => void }) {
  const [q, setQ] = useState("");
  const inDraft = new Set(draft.entries.map((e) => e.entryId));
  const hits = bank.entries.filter((e) => matches(e, bank.bullets, q));
  return (
    <section className={`card pad ${r.section}`} aria-label="Search the bank">
      <span className="label">Bank</span>
      <input className="input" type="search" placeholder="Search entries and bullets" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search the bank" />
      <div className={b.picker}>
        {hits.length === 0 ? (
          <p className={r.note} style={{ padding: "var(--s-2) var(--s-3)", margin: 0 }}>
            Nothing in the bank matches.
          </p>
        ) : (
          hits.map((e) => {
            const all = bank.bullets.filter((x) => x.entry_id === e.id);
            const tagged = tag ? all.filter((x) => x.tags.includes(tag)).length : 0;
            const added = inDraft.has(e.id);
            return (
              <button key={e.id} type="button" className={b.pick} disabled={added} onClick={() => add(e)}>
                {entryLabel(e)}
                <span className={b.pickMeta}>
                  {added
                    ? "On this resume"
                    : e.kind === "education"
                      ? "Education block"
                      : tagged
                        ? `Adds ${tagged} of ${all.length} bullets (tagged for this base)`
                        : `Adds all ${all.length} bullets`}
                </span>
              </button>
            );
          })
        )}
      </div>
      <Link className="btn btn-sm btn-ghost" href={BANK_HREF}>
        Open the bank
      </Link>
    </section>
  );
}

// ---- The screen -------------------------------------------------------------------------------------

export function ResumeBuilder({ kind, id }: { kind: JobTarget["kind"]; id: string }) {
  const job = useJobTarget(kind, id);
  const bankLoad = useResumeBank();
  const router = useRouter();
  const owner: JobOwner = useMemo(() => ({ kind, id }), [kind, id]);
  const appliedAs = kind === "reminder" ? job.data?.applicationId : null;
  useEffect(() => {
    if (appliedAs) router.replace(`/tabs/applications/${appliedAs}/resume`);
  }, [appliedAs, router]);
  // An application's builder first takes over drafts from the to-apply item it came from.
  const [carried, setCarried] = useState(kind !== "application");
  useEffect(() => {
    if (kind !== "application") return;
    let live = true;
    carryReminderDrafts(id).finally(() => live && setCarried(true));
    return () => {
      live = false;
    };
  }, [kind, id]);

  if (job.state === "missing" || job.state === "failed" || bankLoad.state === "failed") {
    return (
      <main className={`screen ${b.wide}`}>
        <ScreenHeader title="Tailor resume" back={jobHref(owner)} />
        <p className="faint">{job.state === "missing" ? "Not found." : "Failed to load."}</p>
      </main>
    );
  }
  if (!job.data || !bankLoad.data || appliedAs || !carried) return <PageSkeleton />;
  if (bankLoad.data.templates.length === 0) {
    return (
      <main className={`screen ${b.wide}`}>
        <ScreenHeader title="Tailor resume" back={jobHref(owner)} />
        <p className="faint">No templates yet. Import your resumes into the bank first.</p>
      </main>
    );
  }
  return <Builder owner={owner} job={job.data} bank={bankLoad.data} />;
}

const BASE_OWNER: DraftOwner = { kind: "base" };

/**
 * The Resume tab's Base section: the builder on a template's base resume itself, tied to no
 * application. Save as base writes it to the template; Copy LaTeX copies it and saves nothing.
 * Rendered inside the Resume tab's screen, so it has no header of its own.
 */
export function BaseBuilder({ templateId, onFullScreen }: { templateId: string | null; onFullScreen?: (open: boolean) => void }) {
  const bankLoad = useResumeBank();
  if (bankLoad.state === "failed" && !bankLoad.data) {
    return (
      <p role="alert" className="muted">
        Failed to load.{" "}
        <button type="button" className="btn btn-sm" onClick={bankLoad.reload}>
          Retry
        </button>
      </p>
    );
  }
  if (!bankLoad.data) return <PageSkeleton />;
  if (bankLoad.data.templates.length === 0) return <p className="faint">No templates yet. Import your resumes into the bank first.</p>;
  // Keyed by the template in the URL, so a link to another template's base opens it (picking
  // one here updates the URL too, and its draft is already stored, so nothing is lost).
  return <Builder key={templateId ?? ""} owner={BASE_OWNER} job={null} bank={bankLoad.data} initialTemplate={templateId} onFullScreen={onFullScreen} />;
}

/**
 * `job` is null in the Base section (owner kind 'base'): no snapshot, no Copy as prompt, no job
 * header. `onFullScreen` hears when the bullet editor covers the screen.
 */
function Builder({ owner, job, bank, initialTemplate = null, onFullScreen }: {
  owner: DraftOwner;
  job: JobTarget | null;
  bank: Bank;
  initialTemplate?: string | null;
  onFullScreen?: (open: boolean) => void;
}) {
  const [templateId, setTemplateId] = useState<string>(() => {
    const saved = lastPick(owner);
    return bank.templates.find((t) => t.id === initialTemplate)?.id ?? bank.templates.find((t) => t.id === saved)?.id ?? bank.templates[0].id;
  });
  const template = bank.templates.find((t) => t.id === templateId) ?? bank.templates[0];
  const [draft, setDraft] = useState<Draft>(() => loadDraft(owner, template.id)?.draft ?? draftFromBase(template, bank));
  const [open, setOpen] = useState<Open>(null);
  const [editing, setEditing] = useState<{ entryKey: string; bulletKey: string | null } | null>(null);
  const [fallback, setFallback] = useState<string | null>(null);
  const [copying, setCopying] = useState(false);
  const [stored, setStored] = useState(true);
  const box = useRef<HTMLTextAreaElement>(null);
  const dirty = useRef(false);
  const draftNow = useRef(draft);
  draftNow.current = draft;
  // Base section, one rule: the draft is stored only once you change it. Until then (and again
  // after Start over, a complete Save as base, or another tab doing either) nothing is stored
  // and the draft follows the saved base: it's rebuilt when the template or bank changes.
  // A job's builder always keeps its own draft.
  const [startsLocal] = useState(() => isJobOwner(owner) || !!loadDraft(owner, template.id));
  const local = useRef(startsLocal);
  const tag = templateTag(template.name);

  // Every change is made from the latest draft (so a slow Save to bank can't undo a newer edit).
  const change = useCallback((f: (d: Draft) => Draft) => {
    dirty.current = true;
    local.current = true;
    setDraft((d) => ({ ...f(d), updatedAt: new Date().toISOString() }));
  }, []);

  // While the bullet editor is open the draft is never replaced under it (its text would go);
  // a follow waits, and the rebuild effect below catches up once it closes.
  const editingNow = useRef(false);
  editingNow.current = editing !== null;
  // Mounted: a Save as base that finishes after you left Base must not touch storage.
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  /** Base section: back to following the saved base, with nothing stored. */
  const followBase = useCallback((t: BuilderTemplate, from: Bank) => {
    dirty.current = false;
    local.current = false;
    forgetBaseDraft(t.id);
    if (!editingNow.current) setDraft(draftFromBase(t, from));
  }, []);

  // The same builder open in another tab: its autosave becomes this tab's draft, so an edit here
  // builds on it instead of writing back an older copy over it.
  useEffect(() => {
    const key = draftKey(owner, template.id);
    const onStorage = (e: StorageEvent) => {
      // Base: the other tab went back to the saved base (Start over, or a Save as base that may
      // have changed it). If the key is still gone, follow, and re-read the bank and templates so
      // the base followed is the one just saved; the rebuild effect then shows it.
      if (e.key === key && e.newValue === null && !isJobOwner(owner)) {
        if (loadDraft(owner, template.id)) return;
        dirty.current = false;
        local.current = false;
        // The base as last loaded right away (so the dropped draft never shows, even if the
        // re-read fails), then the re-read brings in a base the other tab may have just saved.
        if (!editingNow.current) setDraft(draftFromBase(template, bank));
        dataChanged();
        return;
      }
      if (e.key !== key || e.newValue === null) return;
      const theirs = readStoredDraft(e.newValue, template.id);
      if (!theirs) return;
      dirty.current = false;
      if (theirs.draft.updatedAt > draftNow.current.updatedAt) local.current = true;
      setDraft((mine) => (theirs.draft.updatedAt > mine.updatedAt ? theirs.draft : mine));
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [owner, template, bank]);

  // Autosave on this device after each change. Nothing goes to the server here.
  useEffect(() => {
    if (!dirty.current) return;
    setStored(storeDraft(owner, { draft, company: job?.company ?? "" }));
  }, [draft, owner, job?.company]);

  // Base section: a following draft is rebuilt when the saved base or the bank changes (a Save
  // as base elsewhere, an Undo, a bank edit), but not while the bullet editor is open, and only
  // when the resume it gives differs (so open pickers keep their place).
  useEffect(() => {
    if (isJobOwner(owner) || local.current || editing) return;
    const next = draftFromBase(template, bank);
    const same = (d: Draft) => JSON.stringify(toSelection(d, bank, template.sectionOrder)) === JSON.stringify(toSelection(next, bank, template.sectionOrder));
    setDraft((d) => (same(d) ? d : next));
  }, [owner, template, bank, editing]);

  const pick = (tid: string) => {
    const t = bank.templates.find((x) => x.id === tid);
    if (!t) return;
    rememberPick(owner, tid);
    // The Base section keeps the template in the URL, so a refresh or a shared link opens it.
    if (!job) {
      const q = new URLSearchParams(window.location.search);
      q.set("template", tid);
      window.history.replaceState(null, "", `${window.location.pathname}?${q}`);
    }
    dirty.current = false;
    setTemplateId(tid);
    const kept = loadDraft(owner, tid);
    local.current = isJobOwner(owner) || !!kept;
    setDraft(kept?.draft ?? draftFromBase(t, bank));
    setOpen(null);
    setFallback(null);
  };

  // Saved as this item's draft (not just cleared), so a draft carried over from its to-apply
  // item can't come back on the next visit.
  // In the Base section it goes back to following the saved base instead.
  const startOver = () => {
    if (isJobOwner(owner)) change(() => draftFromBase(template, bank));
    else followBase(template, bank);
    setOpen(null);
  };

  useEffect(() => {
    if (fallback !== null) box.current?.select();
  }, [fallback]);

  const selection = useMemo(() => toSelection(draft, bank, template.sectionOrder), [draft, bank, template.sectionOrder]);
  const fit = useMemo(() => fitTarget([template]), [template]);
  const blockers = useMemo(() => copyLatexBlockers(selection, template.sectionOrder), [selection, template.sectionOrder]);
  const texNow = useMemo(
    () => (fallback === null ? null : generate({ preambleTex: template.preambleTex, headerTex: template.headerTex, skillsOpenTex: template.skillsOpenTex, sectionOrder: template.sectionOrder }, selection)),
    [fallback, selection, template],
  );
  // Only while nothing blocks Copy LaTeX: a blocked draft can still generate the same bytes
  // (an entry whose section the template lacks is left out), and the box must not offer them.
  const showFallback = fallback !== null && blockers.length === 0 && fallback === texNow;
  const now = counts(selection, template.sectionOrder);
  const base = useMemo(() => counts(toSelection(draftFromBase(template, bank), bank, template.sectionOrder), template.sectionOrder), [template, bank]);

  const copy = () => {
    if (blockers.length || unconfigured) return;
    const tex = generate({ preambleTex: template.preambleTex, headerTex: template.headerTex, skillsOpenTex: template.skillsOpenTex, sectionOrder: template.sectionOrder }, selection);
    const frozen = selection;
    setFallback(null);
    setCopying(true);
    const finish = async (clipboard: boolean) => {
      if (!clipboard) setFallback(tex);
      // The Base section belongs to no application: the file is copied and nothing is saved.
      if (!isJobOwner(owner) || !job) {
        setCopying(false);
        showToast({ text: baseCopyToast(clipboard) });
        return;
      }
      const res = await saveSnapshot(owner, template.id, frozen, tex);
      setCopying(false);
      if (res.status === "saved") {
        dataChanged();
        showToast({ text: copyToast(job.company, "saved", clipboard), action: res.actionId ? { label: "Undo", run: () => void undo(res.actionId) } : undefined });
      } else if (res.status === "exists") {
        showToast({ text: copyToast(job.company, "exists", clipboard) });
      } else {
        showToast({ text: res.status === "invalid" ? `${copyToast(job.company, "failed", clipboard)} ${res.detail}` : copyToast(job.company, "failed", clipboard), tone: "error" });
      }
    };
    // Called during the tap, with the text already built, so the browser allows it.
    const write = navigator.clipboard?.writeText?.(tex);
    if (!write) return void finish(false);
    write.then(
      () => finish(true),
      () => finish(false),
    );
  };

  const updateEntry = (key: string, f: (e: DraftEntry) => DraftEntry) => change((d) => ({ ...d, entries: d.entries.map((x) => (x.key === key ? f(x) : x)) }));
  // Entries are output grouped by section, so they move only past entries of their own kind.
  const move = (key: string, dir: -1 | 1) => change((d) => moveEntry(d, key, dir));

  const editingEntry = editing ? draft.entries.find((e) => e.key === editing.entryKey) : null;
  const editingBullet = editing && editingEntry && editing.bulletKey ? (editingEntry.bullets.find((x) => x.key === editing.bulletKey) ?? null) : null;
  const covering = !!(editing && editingEntry);
  useEffect(() => {
    onFullScreen?.(covering);
  }, [covering, onFullScreen]);
  useEffect(() => () => onFullScreen?.(false), [onFullScreen]);
  if (editing && editingEntry) {
    return (
      <BulletFitContext.Provider value={fit}>
      <BulletEditor
        title={editingBullet ? `Edit bullet · ${fieldsLabel(editingEntry.fields)}` : `New bullet · ${fieldsLabel(editingEntry.fields)}`}
        before={editingBullet}
        onCancel={() => setEditing(null)}
        onDone={(next) => {
          setEditing(null);
          if (!next) return;
          if (editingBullet) {
            if (next === editingBullet) return;
            updateEntry(editingEntry.key, (e) => ({ ...e, bullets: e.bullets.map((x) => (x.key === editingBullet.key ? { ...x, ...next } : x)) }));
          } else {
            updateEntry(editingEntry.key, (e) => ({ ...e, bullets: [...e.bullets, { key: newKey("b"), ...next, bankId: null, origin: null }] }));
          }
        }}
      />
      </BulletFitContext.Provider>
    );
  }

  const blockerFor = (i: number) => blockers.filter((x) => x.entryIndex === i);
  // The seeded templates start empty until the import fills them: no preamble, no document.
  const unconfigured = !template.preambleTex.trim();
  const groups = sectionGroups(draft, template.sectionOrder);
  const skillsSection = template.sectionOrder.some((t) => resolveSection(t)?.kind === "skills");
  // Base section only: whether this draft is what the template's saved base already is.
  const saved = job ? null : baseState(draft, bank, template);
  // After Save as base wrote everything (nothing left out), the draft follows the new base, so
  // its "edited" marks and Reset to base compare against what was just saved. The same text, now
  // with the new base as its origin; skipped if the draft changed meanwhile.
  // Not when you've left Base meanwhile, when a newer draft is stored (another tab), or when the
  // draft holds a second copy of a bullet (the base keeps one; the draft keeps showing both).
  const rebase = (s: BaseSaved) => {
    if (!alive.current || s.leftOut || s.template.id !== template.id || draftNow.current !== s.draft) return;
    const kept = loadDraft(owner, s.template.id);
    if (kept && kept.draft.updatedAt > s.draft.updatedAt) return;
    if (baseState(s.draft, s.bank, { ...s.template, baseSelection: s.base }).duplicates) return;
    followBase({ ...s.template, baseSelection: s.base }, s.bank);
  };

  const layout = (
    <BulletFitContext.Provider value={fit}>
      <div className={b.layout}>
        <div className={b.main}>
          <section className="card">
            <div className={b.bar}>
              {bank.templates.length > 1 ? (
                <Segmented options={bank.templates.map((t) => ({ value: t.id, label: t.name }))} value={template.id} onChange={pick} />
              ) : (
                <span className="label">{template.name}</span>
              )}
              <span className={b.counts} aria-label="Counts">
                {countText(now)} <span className={b.base}>· base {countText(base)}</span>
              </span>
              <span className={k.row}>
                <button type="button" className="btn btn-sm btn-ghost" onClick={startOver}>
                  Start over from base
                </button>
                <button type="button" className="btn btn-sm btn-primary" disabled={copying || blockers.length > 0 || unconfigured} onClick={copy}>
                  {copying ? "Copying…" : "Copy LaTeX"}
                </button>
              </span>
            </div>
            {unconfigured && (
              <p className={r.warn} style={{ margin: 0, padding: "0 var(--s-4) var(--s-3)" }}>
                The {template.name} template has no preamble yet, so Copy LaTeX is off. Import your resumes, or add the preamble in the{" "}
                <Link href={TEMPLATES_HREF}>templates</Link>.
              </p>
            )}
            {blockers.length > 0 && (
              <ul className={b.blockers} role="alert">
                {blockers.map((x, i) => (
                  <li key={i}>
                    {fieldsLabel(draft.entries[x.entryIndex]?.fields ?? { kind: "experience" })}
                    {x.bulletIndex !== null ? `, bullet ${x.bulletIndex + 1}` : ""}: {x.message}
                  </li>
                ))}
              </ul>
            )}
            {!stored && (
              <p className={r.warn} style={{ margin: 0, padding: "0 var(--s-4) var(--s-3)" }}>
                This browser isn&apos;t saving the draft, so a refresh starts over from the base.
              </p>
            )}
            {fallback !== null && !showFallback && (
              <p className={r.note} style={{ margin: 0, padding: "0 var(--s-4) var(--s-3)" }}>
                Changed since the last copy. Copy LaTeX again for the new version.
              </p>
            )}
            {showFallback && (
              <div style={{ padding: "0 var(--s-4) var(--s-3)" }}>
                <p className={r.note}>The clipboard is blocked here. The LaTeX is selected below; copy it from there.</p>
                <textarea ref={box} className={`input ${r.fallback} ${b.raw}`} readOnly value={fallback ?? ""} onFocus={(e) => e.target.select()} />
              </div>
            )}
          </section>

          {draft.entries.length === 0 && <p className="faint">No entries. Add one from the bank on the right.</p>}
          {groups.map((g) => (
            <div key={g.kind} className={b.main} role="group" aria-label={g.title}>
              <span className="label group-title">{g.title}</span>
              {g.indexes.map((i) => {
                const e = draft.entries[i];
                return (
            <EntryCard
              key={e.key}
              entry={e}
              canUp={entryNeighbour(draft.entries, i, -1) >= 0}
              canDown={entryNeighbour(draft.entries, i, 1) >= 0}
              bank={bank}
              tag={tag}
              blockers={blockerFor(i)}
              open={open}
              setOpen={setOpen}
              update={(f) => updateEntry(e.key, f)}
              move={(dir) => move(e.key, dir)}
              remove={() => change((d) => ({ ...d, entries: d.entries.filter((x) => x.key !== e.key) }))}
              editBullet={(bulletKey) => setEditing({ entryKey: e.key, bulletKey })}
            />
                );
              })}
            </div>
          ))}

          <Skills draft={draft} bank={bank} change={change} hasSection={skillsSection} />
        </div>

        <aside className={b.side}>
          <BankSearch bank={bank} draft={draft} tag={tag} add={(e) => change((d) => (d.entries.some((x) => x.entryId === e.id) ? d : addEntry(d, e, bank, tag)))} />
          {job ? (
            <>
              <section className={`card pad ${r.section}`} aria-label="Base resume">
                <span className="label">{template.name} base</span>
                <p className={r.note} style={{ margin: 0 }}>
                  Makes this resume the {template.name} base (its bank bullets, in this order) and its plain text the one Copy as prompt uses.
                </p>
                <UseAsBase template={template} draft={draft} />
              </section>
              <CopyPrompt target={job} />
            </>
          ) : (
            <section className={`card pad ${r.section}`} aria-label="Save as base">
              <span className="label">{template.name} base</span>
              <p className={r.note} role="status" style={{ margin: 0 }}>
                {saved?.saved
                  ? `This is the saved ${template.name} base.`
                  : `Not saved as the ${template.name} base yet. Until you save it, this draft stays on this device only.`}
              </p>
              {!!saved?.duplicates && (
                <p className={r.warn} role="status" style={{ margin: 0 }}>
                  {saved.duplicates === 1 ? "There's an extra copy of a bullet or skill line here." : `There are ${saved.duplicates} extra copies of bullets or skill lines here.`} A
                  base keeps each once, so Save as base saves one copy.
                </p>
              )}
              <p className={r.note} style={{ margin: 0 }}>
                Save as base makes this the {template.name} base (its bank bullets, in this order) and its plain text the one Copy as prompt uses. Every new
                Tailor resume starts from it; resumes already saved with an application never change.
              </p>
              <UseAsBase template={template} draft={draft} label="Save as base" onSaved={rebase} />
              <LatestTailorDraft t={template} unsaved={!saved?.saved} onUse={(d) => (change(() => adoptDraft(d, template, bank)), setOpen(null))} />
            </section>
          )}
        </aside>
      </div>
    </BulletFitContext.Provider>
  );

  if (!job) return layout;
  return (
    <main className={`screen ${b.wide}`}>
      <ScreenHeader
        title={`Tailor · ${job.company}`}
        back={isJobOwner(owner) ? jobHref(owner) : resumeHref()}
        // Sent it: the builder follows the item to its application, drafts and all (appliedAs).
        right={owner.kind === "reminder" ? <MarkApplied item={job} /> : undefined}
      />
      {layout}
    </main>
  );
}

function Skills({ draft, bank, change, hasSection }: { draft: Draft; bank: Bank; change: (f: (d: Draft) => Draft) => void; hasSection: boolean }) {
  const [swap, setSwap] = useState<string | null>(null);
  if (draft.skills.length === 0) return null;
  const set = (key: string, f: (l: Draft["skills"][number]) => Draft["skills"][number]) => change((d) => ({ ...d, skills: d.skills.map((l) => (l.key === key ? f(l) : l)) }));
  return (
    <section className={`card ${k.entry}`} aria-label="Skills">
      <span className="label">Skills</span>
      {!hasSection && <p className={r.warn}>This template has no skills section, so these lines are left out.</p>}
      {draft.skills.map((l) => {
        const others = bank.skillLines.filter((x) => x.category.trim().toLowerCase() === l.category.trim().toLowerCase() && !(x.category === l.category && x.body === l.body));
        return (
          <div key={l.key} className={r.section}>
            <div className={b.skill}>
              <span className={b.skillCat}>{l.category}</span>
              <input className="input" value={l.body} aria-label={`${l.category} skills`} onChange={(e) => set(l.key, (x) => ({ ...x, body: e.target.value }))} />
              <span className={k.row}>
                <button type="button" className="btn btn-sm btn-ghost" aria-expanded={swap === l.key} onClick={() => setSwap(swap === l.key ? null : l.key)}>
                  Swap
                </button>
                {l.origin && skillEdited(l) && (
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => set(l.key, (x) => ({ ...x, category: x.origin!.category, body: x.origin!.body, bankId: x.origin!.bankId }))}>
                    Reset
                  </button>
                )}
              </span>
            </div>
            {swap === l.key && (
              <div className={b.picker} role="listbox" aria-label={`Other ${l.category} lines`}>
                {others.length === 0 ? (
                  <p className={r.note} style={{ padding: "var(--s-2) var(--s-3)", margin: 0 }}>
                    No other saved {l.category} line.
                  </p>
                ) : (
                  others.map((o) => (
                    <button key={o.id} type="button" className={b.pick} onClick={() => (set(l.key, (x) => ({ ...x, category: o.category, body: o.body, bankId: o.id })), setSwap(null))}>
                      {o.body}
                      <span className={b.pickMeta}>{o.tags.map((t) => BANK_TAGS.find((x) => x.tag === t)?.label ?? t).join(", ") || "untagged"}</span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}
