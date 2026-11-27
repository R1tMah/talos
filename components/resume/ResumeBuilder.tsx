"use client";

// The builder (laptop layout): pick a base, retype the bullets you want to change, pull in an
// entry from the bank, then Copy LaTeX. The working draft lives on this device only; Copy
// LaTeX is the one server write (plus Save to bank and Use current resume as base, which you
// tap for). Everything is shown as plain text; nothing is set as HTML. No model is called.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PageSkeleton } from "@/components/Skeleton";
import { ScreenHeader, Segmented } from "@/components/ui";
import { BANK_TAGS, bulletWarnings, entryLabel, toggleTag, type BankBulletRow, type BankEntryRow } from "@/lib/resumeBank";
import {
  addEntry,
  bankBulletFor,
  bulletEdited,
  canSaveToBank,
  copyToast,
  countText,
  counts,
  draftFromBase,
  editorFinish,
  editorStart,
  newKey,
  skillEdited,
  templateTag,
  toggleMode,
  toSelection,
  type BulletText,
  type Draft,
  type DraftBullet,
  type DraftEntry,
  type DraftOwner,
  type EditorMode,
} from "@/lib/resumeBuilder";
import { clearDraft, lastPick, loadDraft, rememberPick, saveSnapshot, storeDraft } from "@/lib/resumeBuilderData";
import { bankApi, useResumeBank, type Bank, type TemplateRow } from "@/lib/resumeBankData";
import { useJobTarget, type JobTarget } from "@/lib/resumeData";
import { copyLatexBlockers, generate, latexToPlain, resolveSection, type CopyBlocker } from "@/lib/resumeTex/index";
import { dataChanged, showToast, undo } from "@/lib/undo";
import { CopyPrompt } from "./CopyPrompt";
import { fieldsLabel, UseAsBase } from "./UseAsBase";
import b from "./builder.module.css";
import k from "./bank.module.css";
import r from "./resume.module.css";

const jobHref = (o: DraftOwner) => (o.kind === "application" ? `/tabs/applications/${o.id}` : `/tabs/applications/to-apply/${o.id}`);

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
  onSaved: (id: string, entryId: string) => void;
  onClose: () => void;
}) {
  const choices = bank.entries.filter((e) => e.kind !== "education");
  const [target, setTarget] = useState(choices.some((e) => e.id === entryId) ? entryId : (choices[0]?.id ?? ""));
  const [tags, setTags] = useState<string[]>(tag ? [tag] : []);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const save = async () => {
    setBusy(true);
    const res = await bankApi.saveBullet(target, bullet.body, bullet.format, tags, "bank");
    setBusy(false);
    if (res.status === "saved") {
      if (res.id) onSaved(res.id, target);
      onClose();
    } else if (res.status === "exists") {
      if (res.id) onSaved(res.id, target);
      setMessage({ text: "That's already in the bank under that entry. Nothing was added." });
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
  change: (next: DraftBullet | null) => void;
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
        <span className={b.bulletTools}>
          <button type="button" className="btn btn-sm btn-ghost" onClick={edit}>
            Edit
          </button>
          <button type="button" className="btn btn-sm btn-ghost" aria-expanded={swapOpen} onClick={() => setOpen(swapOpen ? null : { kind: "swap", key: bullet.key })}>
            Swap version
          </button>
          {bullet.origin && edited && (
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => change({ ...bullet, body: bullet.origin!.body, format: bullet.origin!.format, bankId: bullet.origin!.bankId })}>
              Reset to base
            </button>
          )}
          {saveable && (
            <button type="button" className="btn btn-sm" aria-expanded={saveOpen} onClick={() => setOpen(saveOpen ? null : { kind: "save", key: bullet.key })}>
              Save to bank
            </button>
          )}
          <button type="button" className="btn btn-sm btn-ghost" aria-label="Remove bullet" onClick={() => change(null)}>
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
                onClick={() => (change({ ...bullet, body: o.body, format: o.format === "latex" ? "latex" : "plain", bankId: o.id }), setOpen(null))}
              >
                <BulletLine x={{ body: o.body, format: o.format === "latex" ? "latex" : "plain" }} />
                <span className={b.pickMeta}>{o.tags.map((t) => BANK_TAGS.find((x) => x.tag === t)?.label ?? t).join(", ") || "untagged"}</span>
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
          onSaved={(id, entryId) => {
            if (entryId === entry.entryId) change({ ...bullet, bankId: id });
          }}
          onClose={() => setOpen(null)}
        />
      )}
    </li>
  );
}

function EntryCard({ entry, index, total, bank, tag, blockers, open, setOpen, update, move, remove, editBullet }: {
  entry: DraftEntry;
  index: number;
  total: number;
  bank: Bank;
  tag: string | null;
  blockers: CopyBlocker[];
  open: Open;
  setOpen: (o: Open) => void;
  update: (e: DraftEntry) => void;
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
  const setBullet = (key: string, next: DraftBullet | null) =>
    update({ ...entry, bullets: next ? entry.bullets.map((x) => (x.key === key ? next : x)) : entry.bullets.filter((x) => x.key !== key) });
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
          <button type="button" className="btn btn-sm btn-ghost" aria-label={`Move ${entryLabel(f)} up`} disabled={index === 0} onClick={() => move(-1)}>
            Up
          </button>
          <button type="button" className="btn btn-sm btn-ghost" aria-label={`Move ${entryLabel(f)} down`} disabled={index === total - 1} onClick={() => move(1)}>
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
                change={(next) => setBullet(x.key, next)}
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
                      update({ ...entry, bullets: [...entry.bullets, { key: newKey("b"), body: o.body, format: o.format === "latex" ? "latex" : "plain", bankId: o.id, origin: null }] })
                    }
                  >
                    <BulletLine x={{ body: o.body, format: o.format === "latex" ? "latex" : "plain" }} />
                    <span className={b.pickMeta}>{o.tags.map((t) => BANK_TAGS.find((x) => x.tag === t)?.label ?? t).join(", ") || "untagged"}</span>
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
      <Link className="btn btn-sm btn-ghost" href="/tabs/applications/resume-bank">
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
  const owner: DraftOwner = useMemo(() => ({ kind, id }), [kind, id]);
  const appliedAs = kind === "reminder" ? job.data?.applicationId : null;
  useEffect(() => {
    if (appliedAs) router.replace(`/tabs/applications/${appliedAs}/resume`);
  }, [appliedAs, router]);

  if (job.state === "missing" || job.state === "failed" || bankLoad.state === "failed") {
    return (
      <main className={`screen ${b.wide}`}>
        <ScreenHeader title="Tailor resume" back={jobHref(owner)} />
        <p className="faint">{job.state === "missing" ? "Not found." : "Failed to load."}</p>
      </main>
    );
  }
  if (!job.data || !bankLoad.data || appliedAs) return <PageSkeleton />;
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

function Builder({ owner, job, bank }: { owner: DraftOwner; job: JobTarget; bank: Bank }) {
  const [templateId, setTemplateId] = useState<string>(() => {
    const saved = lastPick(owner);
    return bank.templates.find((t) => t.id === saved)?.id ?? bank.templates[0].id;
  });
  const template = bank.templates.find((t) => t.id === templateId) ?? bank.templates[0];
  const [draft, setDraft] = useState<Draft>(() => loadDraft(owner, template.id)?.draft ?? draftFromBase(template, bank));
  const [open, setOpen] = useState<Open>(null);
  const [editing, setEditing] = useState<{ entryKey: string; bulletKey: string | null } | null>(null);
  const [fallback, setFallback] = useState<string | null>(null);
  const [copying, setCopying] = useState(false);
  const [stored, setStored] = useState(true);
  const box = useRef<HTMLTextAreaElement>(null);
  const tag = templateTag(template.name);

  // Autosave on this device, every change. Nothing goes to the server here.
  const change = useCallback(
    (next: Draft) => {
      const d = { ...next, updatedAt: new Date().toISOString() };
      setDraft(d);
      setStored(storeDraft(owner, { draft: d, company: job.company }));
    },
    [owner, job.company],
  );

  const pick = (tid: string) => {
    const t = bank.templates.find((x) => x.id === tid);
    if (!t) return;
    rememberPick(owner, tid);
    setTemplateId(tid);
    setDraft(loadDraft(owner, tid)?.draft ?? draftFromBase(t, bank));
    setOpen(null);
    setFallback(null);
  };

  const startOver = () => {
    clearDraft(owner, template.id);
    setDraft(draftFromBase(template, bank));
    setOpen(null);
  };

  useEffect(() => {
    if (fallback !== null) box.current?.select();
  }, [fallback]);

  const selection = useMemo(() => toSelection(draft, bank, template.sectionOrder), [draft, bank, template.sectionOrder]);
  const blockers = useMemo(() => copyLatexBlockers(selection, template.sectionOrder), [selection, template.sectionOrder]);
  const now = counts(selection, template.sectionOrder);
  const base = useMemo(() => counts(toSelection(draftFromBase(template, bank), bank, template.sectionOrder), template.sectionOrder), [template, bank]);

  const copy = () => {
    if (blockers.length) return;
    const tex = generate({ preambleTex: template.preambleTex, headerTex: template.headerTex, sectionOrder: template.sectionOrder }, selection);
    const frozen = selection;
    setFallback(null);
    setCopying(true);
    const finish = async (clipboard: boolean) => {
      if (!clipboard) setFallback(tex);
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

  const updateEntry = (e: DraftEntry) => change({ ...draft, entries: draft.entries.map((x) => (x.key === e.key ? e : x)) });
  const moveEntry = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= draft.entries.length) return;
    const entries = [...draft.entries];
    [entries[i], entries[j]] = [entries[j], entries[i]];
    change({ ...draft, entries });
  };

  const editingEntry = editing ? draft.entries.find((e) => e.key === editing.entryKey) : null;
  const editingBullet = editing && editingEntry && editing.bulletKey ? (editingEntry.bullets.find((x) => x.key === editing.bulletKey) ?? null) : null;
  if (editing && editingEntry) {
    return (
      <BulletEditor
        title={editingBullet ? `Edit bullet · ${fieldsLabel(editingEntry.fields)}` : `New bullet · ${fieldsLabel(editingEntry.fields)}`}
        before={editingBullet}
        onCancel={() => setEditing(null)}
        onDone={(next) => {
          setEditing(null);
          if (!next) return;
          if (editingBullet) {
            if (next === editingBullet) return;
            updateEntry({ ...editingEntry, bullets: editingEntry.bullets.map((x) => (x.key === editingBullet.key ? { ...x, ...next, bankId: x.bankId } : x)) });
          } else {
            updateEntry({ ...editingEntry, bullets: [...editingEntry.bullets, { key: newKey("b"), ...next, bankId: null, origin: null }] });
          }
        }}
      />
    );
  }

  const blockerFor = (i: number) => blockers.filter((x) => x.entryIndex === i);
  const skillsSection = template.sectionOrder.some((t) => resolveSection(t)?.kind === "skills");

  return (
    <main className={`screen ${b.wide}`}>
      <ScreenHeader title={`Tailor · ${job.company}`} back={jobHref(owner)} />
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
                <button type="button" className="btn btn-sm btn-primary" disabled={copying || blockers.length > 0} onClick={copy}>
                  {copying ? "Copying…" : "Copy LaTeX"}
                </button>
              </span>
            </div>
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
            {fallback !== null && (
              <div style={{ padding: "0 var(--s-4) var(--s-3)" }}>
                <p className={r.note}>The clipboard is blocked here. The LaTeX is selected below; copy it from there.</p>
                <textarea ref={box} className={`input ${r.fallback} ${b.raw}`} readOnly value={fallback} onFocus={(e) => e.target.select()} />
              </div>
            )}
          </section>

          {draft.entries.length === 0 && <p className="faint">No entries. Add one from the bank on the right.</p>}
          {draft.entries.map((e, i) => (
            <EntryCard
              key={e.key}
              entry={e}
              index={i}
              total={draft.entries.length}
              bank={bank}
              tag={tag}
              blockers={blockerFor(i)}
              open={open}
              setOpen={setOpen}
              update={updateEntry}
              move={(dir) => moveEntry(i, dir)}
              remove={() => change({ ...draft, entries: draft.entries.filter((x) => x.key !== e.key) })}
              editBullet={(bulletKey) => setEditing({ entryKey: e.key, bulletKey })}
            />
          ))}

          <Skills draft={draft} bank={bank} change={change} hasSection={skillsSection} />
        </div>

        <aside className={b.side}>
          <BankSearch bank={bank} draft={draft} tag={tag} add={(e) => change(addEntry(draft, e, bank, tag))} />
          <section className={`card pad ${r.section}`} aria-label="Base resume">
            <span className="label">{template.name} base</span>
            <p className={r.note} style={{ margin: 0 }}>
              Makes this resume the {template.name} base (its bank bullets, in this order) and its plain text the one Copy as prompt uses.
            </p>
            <UseAsBase template={template as TemplateRow} bank={bank} draft={draft} />
          </section>
          <CopyPrompt target={job} />
        </aside>
      </div>
    </main>
  );
}

function Skills({ draft, bank, change, hasSection }: { draft: Draft; bank: Bank; change: (d: Draft) => void; hasSection: boolean }) {
  const [swap, setSwap] = useState<string | null>(null);
  if (draft.skills.length === 0) return null;
  const set = (key: string, f: (l: Draft["skills"][number]) => Draft["skills"][number]) => change({ ...draft, skills: draft.skills.map((l) => (l.key === key ? f(l) : l)) });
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
