"use client";

// The bullet bank (laptop layout): entries grouped by kind with their bullets and tags, skill
// lines, and a bullet search (the Resume tab's Bank section), and the templates (its Templates
// section). Everything is shown and edited as plain text; nothing is ever set as HTML. Editing
// here changes the bank only, never an application's saved resume.

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { PageSkeleton } from "@/components/Skeleton";
import {
  BANK_TAGS,
  bulletCountLine,
  bulletWarnings,
  entryLabel,
  groupBank,
  moveItem,
  tagLabel,
  templateChanges,
  toggleTag,
  unknownSections,
  type BankBulletRow,
  type BankEntryWithBullets,
  type EntryKind,
  type TemplateText,
} from "@/lib/resumeBank";
import { bankApi, useResumeBank, type BankWrite, type BulletSearch, type EntryFields, type SkillLineRow, type TemplateRow } from "@/lib/resumeBankData";
import { SKILLS_OPEN } from "@/lib/resumeTex";
import { showToast } from "@/lib/undo";
import { fitTarget } from "@/lib/bulletFit/fitTarget";
import { BulletFit } from "./BulletFit";
import { BulletFitContext } from "./BulletFitContext";
import { Snippet } from "./JdSearch";
import { BaseLink } from "./UseAsBase";
import { resumeHref } from "@/lib/resumeTab";
import s from "./bank.module.css";
import r from "./resume.module.css";

/** What a write's outcome says, or null when it saved. */
function problemOf(res: BankWrite, existsText = "That's already in the bank."): string | null {
  switch (res.status) {
    case "saved":
      return null;
    case "exists":
      return existsText;
    case "invalid":
      return res.detail;
    case "not_found":
      return "It was removed. Reload the page.";
    default:
      return "Failed. Try again.";
  }
}

/** A removal: its Undo toast comes from the data layer; a failure gets a toast here. */
async function removing(p: Promise<BankWrite>) {
  const problem = problemOf(await p);
  if (problem) showToast({ text: problem, tone: "error" });
}

function TagChips({ tags }: { tags: string[] }) {
  if (!tags.length) return null;
  return (
    <span className={s.tags}>
      {tags.map((t) => (
        <span key={t} className="tag tag-accent">
          {tagLabel(t)}
        </span>
      ))}
    </span>
  );
}

function TagToggles({ tags, onChange }: { tags: string[]; onChange: (t: string[]) => void }) {
  return (
    <span className={s.row} role="group" aria-label="Tags">
      {BANK_TAGS.map(({ tag, label }) => (
        <button key={tag} type="button" className={`btn btn-sm ${s.toggle}`} aria-pressed={tags.includes(tag)} onClick={() => onChange(toggleTag(tags, tag))}>
          {label}
        </button>
      ))}
    </span>
  );
}

function Warnings({ body, format }: { body: string; format: string }) {
  const w = bulletWarnings(body, format);
  if (!w.length) return null;
  return (
    <div role="status">
      {w.map((x, i) => (
        <p key={i} className={r.warn}>
          {x.message}
        </p>
      ))}
    </div>
  );
}

// ---- Bullets --------------------------------------------------------------------------------

function BulletForm({
  initial, onSave, onCancel, saveLabel,
}: {
  initial: { body: string; format: string; tags: string[] };
  onSave: (v: { body: string; format: string; tags: string[] }) => Promise<string | null>;
  onCancel: () => void;
  saveLabel: string;
}) {
  const [body, setBody] = useState(initial.body);
  const [format, setFormat] = useState(initial.format);
  const [tags, setTags] = useState(initial.tags);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const problem = await onSave({ body, format, tags });
    setBusy(false);
    setError(problem);
  };
  return (
    <div className={s.form}>
      <textarea
        className={`input ${format === "latex" ? s.tex : ""}`}
        aria-label="Bullet text"
        placeholder={format === "latex" ? "Raw LaTeX, output exactly as written" : "Plain text, escaped on output"}
        value={body}
        onChange={(e) => setBody(e.target.value)}
      />
      <Warnings body={body} format={format} />
      <BulletFit bullet={{ body, format }} mode="live" />
      <div className={s.row}>
        <div className="seg" role="group" aria-label="Format">
          <button type="button" aria-pressed={format === "plain"} onClick={() => setFormat("plain")}>
            Plain
          </button>
          <button type="button" aria-pressed={format === "latex"} onClick={() => setFormat("latex")}>
            Raw LaTeX
          </button>
        </div>
        <TagToggles tags={tags} onChange={setTags} />
      </div>
      {error && (
        <p className={r.error} role="alert">
          {error}
        </p>
      )}
      <div className={s.row}>
        <button type="button" className="btn btn-sm btn-primary" disabled={busy || !body.trim()} onClick={save}>
          {saveLabel}
        </button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function BulletItem({ b }: { b: BankBulletRow }) {
  const [editing, setEditing] = useState(false);
  if (editing) {
    return (
      <li className={s.bullet}>
        <div style={{ flex: 1 }}>
          <BulletForm
            initial={b}
            saveLabel="Save"
            onCancel={() => setEditing(false)}
            onSave={async (v) => {
              const p = problemOf(await bankApi.updateBullet(b.id, v.body, v.format, v.tags));
              if (!p) setEditing(false);
              return p;
            }}
          />
        </div>
      </li>
    );
  }
  return (
    <li className={s.bullet}>
      <p className={`${s.bulletBody} ${b.format === "latex" ? s.code : ""}`}>{b.body}</p>
      <span className={s.tags}>
        <BulletFit bullet={b} />
        {b.format === "latex" && <span className="tag tag-outline">LaTeX</span>}
        <TagChips tags={b.tags} />
      </span>
      <button type="button" className="btn btn-sm btn-ghost" onClick={() => setEditing(true)}>
        Edit
      </button>
      <button type="button" className="btn btn-sm btn-ghost" aria-label="Remove bullet" onClick={() => removing(bankApi.deleteBullet(b.id))}>
        Remove
      </button>
    </li>
  );
}

// ---- Entries --------------------------------------------------------------------------------

const emptyFields: EntryFields = { title: "", org: "", tech: "", dates_text: "", url: "", raw_tex: "", tags: [] };

function EntryForm({
  kind, initial, onSave, onCancel, saveLabel,
}: {
  kind: EntryKind | string;
  initial: EntryFields;
  onSave: (f: EntryFields) => Promise<string | null>;
  onCancel: () => void;
  saveLabel: string;
}) {
  const [f, setF] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof EntryFields) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const input = (k: keyof EntryFields, label: string, full = false) => (
    <label className={`field ${full ? s.full : ""}`}>
      <span className="label">{label}</span>
      <input className="input" value={f[k] as string} onChange={set(k)} />
    </label>
  );
  return (
    <div className={s.form}>
      <div className={s.formGrid}>
        {kind === "experience" && (
          <>
            {input("title", "Role")}
            {input("org", "Company")}
            {input("dates_text", "Dates", true)}
          </>
        )}
        {kind === "project" && (
          <>
            {input("title", "Name")}
            {input("dates_text", "Date")}
            {input("tech", "Tech", true)}
            {input("url", "Link (as written inside \\href)", true)}
          </>
        )}
        {kind === "education" && (
          <>
            {input("title", "Label (not printed)", true)}
            <label className={`field ${s.full}`}>
              <span className="label">LaTeX block, output verbatim</span>
              <textarea className={`input ${s.tex}`} value={f.raw_tex} onChange={set("raw_tex")} />
            </label>
          </>
        )}
      </div>
      <TagToggles tags={f.tags} onChange={(tags) => setF({ ...f, tags })} />
      {error && (
        <p className={r.error} role="alert">
          {error}
        </p>
      )}
      <div className={s.row}>
        <button
          type="button"
          className="btn btn-sm btn-primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError(await onSave(f));
            setBusy(false);
          }}
        >
          {saveLabel}
        </button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function EntryCard({ e }: { e: BankEntryWithBullets }) {
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const meta = [e.kind === "project" ? e.tech : null, e.dates_text, e.kind === "project" ? e.url : null].filter(Boolean).join(" · ");
  return (
    <div className={`card ${s.entry}`}>
      {editing ? (
        <EntryForm
          kind={e.kind}
          saveLabel="Save"
          initial={{ title: e.title ?? "", org: e.org ?? "", tech: e.tech ?? "", dates_text: e.dates_text ?? "", url: e.url ?? "", raw_tex: e.raw_tex ?? "", tags: e.tags }}
          onCancel={() => setEditing(false)}
          onSave={async (f) => {
            const p = problemOf(await bankApi.updateEntry(e.id, f));
            if (!p) setEditing(false);
            return p;
          }}
        />
      ) : (
        <div className={s.entryHead}>
          <div>
            <div className={s.entryTitle}>
              {entryLabel(e)} <TagChips tags={e.tags} />
            </div>
            {meta && <div className={s.entryMeta}>{meta}</div>}
            {e.kind === "education" && e.raw_tex && <p className={`${s.bulletBody} ${s.code}`}>{e.raw_tex}</p>}
          </div>
          <div className={s.row}>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setEditing(true)}>
              Edit
            </button>
            <button type="button" className="btn btn-sm btn-ghost" aria-label={`Remove ${entryLabel(e)}`} onClick={() => removing(bankApi.deleteEntry(e.id))}>
              Remove
            </button>
          </div>
        </div>
      )}
      {e.kind !== "education" && (
        <>
          <ul className={s.bullets}>
            {e.bullets.map((b) => (
              <BulletItem key={b.id} b={b} />
            ))}
          </ul>
          {adding ? (
            <BulletForm
              initial={{ body: "", format: "plain", tags: e.tags }}
              saveLabel="Add to bank"
              onCancel={() => setAdding(false)}
              onSave={async (v) => {
                const p = problemOf(await bankApi.saveBullet(e.id, v.body, v.format, v.tags, "manual"), "That bullet is already under this entry. Nothing was added.");
                if (!p) setAdding(false);
                return p;
              }}
            />
          ) : (
            <div>
              <button type="button" className="btn btn-sm" onClick={() => setAdding(true)}>
                Add bullet
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function EntryGroup({ kind, label, entries }: { kind: EntryKind; label: string; entries: BankEntryWithBullets[] }) {
  const [adding, setAdding] = useState(false);
  return (
    <section className={s.group} aria-label={label}>
      <div className={s.groupHead}>
        <span className="label group-title">{label}</span>
        {!adding && (
          <button type="button" className="btn btn-sm" onClick={() => setAdding(true)}>
            Add {kind === "education" ? "education" : kind}
          </button>
        )}
      </div>
      {adding && (
        <EntryForm
          kind={kind}
          saveLabel="Add"
          initial={emptyFields}
          onCancel={() => setAdding(false)}
          onSave={async (f) => {
            const p = problemOf(await bankApi.addEntry(kind, f), "An entry with that role, company and dates is already in the bank.");
            if (!p) setAdding(false);
            return p;
          }}
        />
      )}
      {entries.length === 0 && !adding && <p className="faint" style={{ margin: 0 }}>None yet.</p>}
      {entries.map((e) => (
        <EntryCard key={e.id} e={e} />
      ))}
    </section>
  );
}

// ---- Skill lines ----------------------------------------------------------------------------

function SkillForm({
  initial, onSave, onCancel, saveLabel,
}: {
  initial: { category: string; body: string; tags: string[] };
  onSave: (v: { category: string; body: string; tags: string[] }) => Promise<string | null>;
  onCancel: () => void;
  saveLabel: string;
}) {
  const [v, setV] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className={s.form}>
      <div className={s.formGrid}>
        <label className="field">
          <span className="label">Category</span>
          <input className="input" value={v.category} onChange={(e) => setV({ ...v, category: e.target.value })} />
        </label>
        <label className="field">
          <span className="label">List</span>
          <input className="input" value={v.body} onChange={(e) => setV({ ...v, body: e.target.value })} />
        </label>
      </div>
      <Warnings body={v.category + v.body} format="plain" />
      <TagToggles tags={v.tags} onChange={(tags) => setV({ ...v, tags })} />
      {error && (
        <p className={r.error} role="alert">
          {error}
        </p>
      )}
      <div className={s.row}>
        <button type="button" className="btn btn-sm btn-primary" onClick={async () => setError(await onSave(v))}>
          {saveLabel}
        </button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function SkillLineItem({ l }: { l: SkillLineRow }) {
  const [editing, setEditing] = useState(false);
  if (editing) {
    return (
      <SkillForm
        initial={l}
        saveLabel="Save"
        onCancel={() => setEditing(false)}
        onSave={async (v) => {
          const p = problemOf(await bankApi.updateSkillLine(l.id, v.category, v.body, v.tags));
          if (!p) setEditing(false);
          return p;
        }}
      />
    );
  }
  return (
    <div className={s.bullet}>
      <p className={s.bulletBody}>
        <b>{l.category}:</b> {l.body}
      </p>
      <TagChips tags={l.tags} />
      <button type="button" className="btn btn-sm btn-ghost" onClick={() => setEditing(true)}>
        Edit
      </button>
      <button type="button" className="btn btn-sm btn-ghost" aria-label={`Remove ${l.category} line`} onClick={() => removing(bankApi.deleteSkillLine(l.id))}>
        Remove
      </button>
    </div>
  );
}

function SkillLines({ lines }: { lines: SkillLineRow[] }) {
  const [adding, setAdding] = useState(false);
  return (
    <section className={s.group} aria-label="Skill lines">
      <div className={s.groupHead}>
        <span className="label group-title">Skills</span>
        {!adding && (
          <button type="button" className="btn btn-sm" onClick={() => setAdding(true)}>
            Add skill line
          </button>
        )}
      </div>
      {adding && (
        <SkillForm
          initial={{ category: "", body: "", tags: [] }}
          saveLabel="Add"
          onCancel={() => setAdding(false)}
          onSave={async (v) => {
            const p = problemOf(await bankApi.addSkillLine(v.category, v.body, v.tags), "That skill line is already in the bank.");
            if (!p) setAdding(false);
            return p;
          }}
        />
      )}
      <div className={`card ${s.entry}`}>
        {lines.length === 0 && <p className="faint" style={{ margin: 0 }}>None yet.</p>}
        {lines.map((l) => (
          <SkillLineItem key={l.id} l={l} />
        ))}
      </div>
    </section>
  );
}

// ---- Templates ------------------------------------------------------------------------------

function TemplateCard({ t }: { t: TemplateRow }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(t.name);
  const [preamble, setPreamble] = useState(t.preambleTex);
  const [header, setHeader] = useState(t.headerTex);
  const [skillsOpen, setSkillsOpen] = useState(t.skillsOpenTex);
  const [order, setOrder] = useState(t.sectionOrder);
  // What the form opened with: a save sends only what changed since, even if the bank reloads meanwhile.
  const [opened, setOpened] = useState<TemplateText>(t);
  const [error, setError] = useState<string | null>(null);
  const unknown = unknownSections(order);
  const reset = () => {
    setOpened({ name: t.name, preambleTex: t.preambleTex, headerTex: t.headerTex, skillsOpenTex: t.skillsOpenTex, sectionOrder: [...t.sectionOrder] });
    setName(t.name);
    setPreamble(t.preambleTex);
    setHeader(t.headerTex);
    setSkillsOpen(t.skillsOpenTex);
    setOrder([...t.sectionOrder]);
    setError(null);
  };
  return (
    <div className={`card ${s.entry}`}>
      <div className={s.entryHead}>
        <div>
          <div className={s.entryTitle}>{t.name}</div>
          <div className={s.entryMeta}>
            Sections: {t.sectionOrder.join(", ")}
          </div>
        </div>
        {!open && (
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => (reset(), setOpen(true))}>
            Edit
          </button>
        )}
      </div>
      <BaseLink t={t} />
      {open && (
        <div className={s.form}>
          <label className="field">
            <span className="label">Name</span>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="field">
            <span className="label">Preamble (everything above \begin{"{document}"}), saved exactly as typed</span>
            <textarea className={`input ${s.tex}`} spellCheck={false} value={preamble} onChange={(e) => setPreamble(e.target.value)} />
          </label>
          <label className="field">
            <span className="label">Header (name and contact block), saved exactly as typed and never part of the prompt text</span>
            <textarea className={`input ${s.tex}`} spellCheck={false} value={header} onChange={(e) => setHeader(e.target.value)} />
          </label>
          <label className="field">
            <span className="label">Skills opening (the lines before the skills list), saved exactly as typed; leave empty for the default</span>
            <textarea className={`input ${s.tex}`} spellCheck={false} value={skillsOpen} placeholder={SKILLS_OPEN} onChange={(e) => setSkillsOpen(e.target.value)} />
          </label>
          <div className="field" role="group" aria-label="Section order">
            <span className="label">Section order</span>
            {order.map((title, i) => (
              <div key={`${i}:${title}`} className={s.row}>
                <span className={s.bulletBody}>{title}</span>
                <button type="button" className="btn btn-sm btn-ghost" aria-label={`Move ${title} up`} disabled={i === 0} onClick={() => setOrder(moveItem(order, i, -1))}>
                  Up
                </button>
                <button type="button" className="btn btn-sm btn-ghost" aria-label={`Move ${title} down`} disabled={i === order.length - 1} onClick={() => setOrder(moveItem(order, i, 1))}>
                  Down
                </button>
              </div>
            ))}
          </div>
          {unknown.length > 0 && (
            <p className={r.warn} role="status">
              Not a known section, so it would be left out: {unknown.join(", ")}
            </p>
          )}
          {error && (
            <p className={r.error} role="alert">
              {error}
            </p>
          )}
          <div className={s.row}>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={async () => {
                // Only the fields edited here, so a save never writes back another tab's older text.
                const p = problemOf(await bankApi.updateTemplate(t, templateChanges(opened, { name, preambleTex: preamble, headerTex: header, skillsOpenTex: skillsOpen, sectionOrder: order })));
                setError(p);
                if (!p) setOpen(false);
              }}
            >
              Save
            </button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setOpen(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Templates({ templates }: { templates: TemplateRow[] }) {
  const [adding, setAdding] = useState(false);
  const [source, setSource] = useState(templates[0]?.id ?? "");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <section className={s.group} aria-label="Templates">
      <div className={s.groupHead}>
        <span className="label group-title">Templates</span>
        {!adding && templates.length > 0 && (
          <button type="button" className="btn btn-sm" onClick={() => (setAdding(true), setSource(templates[0].id), setName(""), setError(null))}>
            Add template
          </button>
        )}
      </div>
      {adding && (
        <div className={s.form}>
          <div className={s.formGrid}>
            <label className="field">
              <span className="label">Copy of</span>
              <select className="input" value={source} onChange={(e) => setSource(e.target.value)}>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="label">New name</span>
              <input className="input" value={name} placeholder="Startup" onChange={(e) => setName(e.target.value)} />
            </label>
          </div>
          <p className="faint" style={{ margin: 0, fontSize: "var(--t-sm)" }}>
            The copy starts with the same preamble, header, section order and base. Editing it never changes the original.
          </p>
          {error && (
            <p className={r.error} role="alert">
              {error}
            </p>
          )}
          <div className={s.row}>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={!name.trim() || !source}
              onClick={async () => {
                const p = problemOf(await bankApi.addTemplate(source, name));
                setError(p);
                if (!p) setAdding(false);
              }}
            >
              Add
            </button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setAdding(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {templates.map((t) => (
        <TemplateCard key={t.id} t={t} />
      ))}
    </section>
  );
}

// ---- Search ---------------------------------------------------------------------------------

function BankSearch({ refresh }: { refresh: unknown }) {
  const [q, setQ] = useState("");
  const [result, setResult] = useState<{ q: string; out: BulletSearch } | null>(null);
  const seq = useRef(0);
  useEffect(() => {
    const term = q.trim();
    if (!term) {
      setResult(null);
      return;
    }
    const n = ++seq.current;
    const t = setTimeout(async () => {
      const out = await bankApi.searchBullets(term);
      if (n === seq.current) setResult({ q: term, out });
    }, 300);
    return () => clearTimeout(t);
  }, [q, refresh]);
  return (
    <section className={r.section} aria-label="Search bullets">
      <input className="input" type="search" placeholder="Search bullets" aria-label="Search bullets" value={q} onChange={(e) => setQ(e.target.value)} />
      {result && q.trim() && (result.out.status === "failed" ? (
        <p className={r.error} role="alert">
          Search failed.
        </p>
      ) : (
        <>
          <p className={r.note} role="status">
            {bulletCountLine(result.out.matches, result.out.total, result.q)}
          </p>
          {result.out.hits.length > 0 && (
            <div className="card">
              {result.out.hits.map((h) => (
                <div key={h.bulletId} className={r.hit}>
                  <div className={r.hitHead}>
                    <span className="cell-main">{entryLabel({ kind: h.kind, title: h.title, org: h.org })}</span>
                    <TagChips tags={h.tags} />
                  </div>
                  <Snippet text={h.snippet} />
                </div>
              ))}
            </div>
          )}
        </>
      ))}
    </section>
  );
}

// ---- Page -----------------------------------------------------------------------------------

/**
 * A part of Recruiting › Resume (app/tabs/resume/ResumeTab.tsx), inside its screen: "bank" is the entries, bullets,
 * skill lines and search; "templates" is each template's preamble, header, skills opening and
 * section order, plus Add template.
 */
export function ResumeBank({ part }: { part: "bank" | "templates" }) {
  const { data, state, reload } = useResumeBank();
  const fit = useMemo(() => (data ? fitTarget(data.templates) : null), [data]);
  if (state === "failed" && !data) {
    return (
      <p role="alert" className="muted">
        Failed.{" "}
        <button type="button" className="btn btn-sm" onClick={reload}>
          Retry
        </button>
      </p>
    );
  }
  if (!data) return <PageSkeleton />;
  if (part === "templates") {
    return (
      <>
        <p className="faint" style={{ margin: 0, fontSize: "var(--t-sm)" }}>
          The LaTeX around your bullets, per template. The base resume itself is edited in <Link href={resumeHref("base")}>Base</Link>.
        </p>
        <Templates templates={data.templates} />
      </>
    );
  }
  const groups = groupBank(data.entries, data.bullets);
  return (
    <BulletFitContext.Provider value={fit}>
      <p className="faint" style={{ margin: 0, fontSize: "var(--t-sm)" }}>
        Your own bullets, by entry. Editing here changes the bank only; a resume already saved with an application never changes. To change a base
        resume, use <Link href={resumeHref("base")}>Base</Link>.
      </p>
      {fit && (
        <p className="faint" style={{ margin: 0, fontSize: "var(--t-sm)" }}>
          Wraps and Nearly full flag bullets that probably don&apos;t fit their line, estimated in the {fit.template.name} template&apos;s font and width.
        </p>
      )}
      <BankSearch refresh={data} />
      {groups.map((g) => (
        <EntryGroup key={g.kind} kind={g.kind} label={g.label} entries={g.entries} />
      ))}
      <SkillLines lines={data.skillLines} />
    </BulletFitContext.Provider>
  );
}
