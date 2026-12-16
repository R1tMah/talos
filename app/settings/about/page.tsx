"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ScreenHeader, Segmented } from "@/components/ui";
import {
  ABOUT_GENERAL, ABOUT_TABS, EDITS_MAX_BYTES, GENERAL_KEY, WATCH_KINDS,
  aboutAllText, aboutDefaults, aboutSections, aboutText, cleanEdits, editsBytes, maxFor, technicalSections, technicalText, watchKey,
  type AboutEdits, type AboutWatchTab,
} from "@/lib/about";
import { ABOUT_TECHNICAL } from "@/lib/aboutTechnical";
import { IconChevron } from "@/components/Icons";
import { useAboutEdits } from "@/lib/aboutData";
import { useArchivedTabs } from "@/lib/archivedTabs";
import { useIsOwner } from "@/lib/useIsOwner";
import type { WatchKind } from "@/lib/watch/types";
import { createClient } from "@/utils/supabase/client";

type View = "general" | "technical";
const VIEW_KEY = "talos.about.view";

/**
 * Settings > About: what Talos is and everything in it, built from lib/about.ts plus live data,
 * in two views: General (plain language) and Technical (how it works, precisely). The view
 * picked is remembered on this device. Edit turns every description of the current view into a
 * text box (the draft holds every key, so saving one view never drops the other's edits); Save stores only what differs from the
 * built-in text (public.about_edits), and an emptied box goes back to the built-in text.
 */
export default function AboutPage() {
  const { archived, failed: archivedFailed } = useArchivedTabs();
  const { edits, save } = useAboutEdits();
  const [watch, setWatch] = useState<AboutWatchTab[] | null | undefined>(undefined);
  const [copied, setCopied] = useState<"" | "Copied" | "Failed">("");
  const [copiedAll, setCopiedAll] = useState<"" | "Copied" | "Failed">("");
  // Every editable key → its text in the boxes, while editing.
  const [draft, setDraft] = useState<AboutEdits | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [view, setView] = useState<View>("general");
  const owner = useIsOwner();
  const canSeeTechnical = owner === true;
  const activeView: View = canSeeTechnical ? view : "general";

  // Read after mounting: the server render has no localStorage.
  useEffect(() => {
    const saved = localStorage.getItem(VIEW_KEY);
    if (saved === "general" || saved === "technical") setView(saved);
  }, []);
  const pickView = (v: View) => {
    setView(v);
    setCopied("");
    localStorage.setItem(VIEW_KEY, v);
  };

  useEffect(() => {
    createClient().from("watch_sources").select("title, kind, enabled").order("position").order("created_at")
      .then(({ data, error }) => setWatch(error ? null : data.map((r) => ({ title: r.title, kind: r.kind as WatchKind, enabled: r.enabled }))));
  }, []);

  const loading = (archived == null && !archivedFailed) || watch === undefined || edits === undefined;
  const sections = useMemo(() => aboutSections(archived ?? new Set(), watch ?? null, edits ?? {}), [archived, watch, edits]);
  const tech = useMemo(() => technicalSections(edits ?? {}), [edits]);
  const defaults = useMemo(() => aboutDefaults(), []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(activeView === "technical" ? technicalText(tech) : aboutText(sections));
      setCopied("Copied");
    } catch {
      setCopied("Failed");
    }
    setTimeout(() => setCopied(""), 2000);
  };

  const copyAll = async () => {
    try {
      await navigator.clipboard.writeText(aboutAllText(sections, tech));
      setCopiedAll("Copied");
    } catch {
      setCopiedAll("Failed");
    }
    setTimeout(() => setCopiedAll(""), 2000);
  };

  const startEditing = () => {
    setError("");
    setDraft(Object.fromEntries([...defaults].map(([k, def]) => [k, edits?.[k] ?? def])));
  };

  const tooLong = draft ? Object.entries(draft).some(([k, t]) => t.length > maxFor(k)) : false;
  const tooBig = draft ? editsBytes(cleanEdits(draft)) > EDITS_MAX_BYTES : false;

  const finish = async () => {
    if (!draft || tooLong || tooBig) return;
    setSaving(true);
    setError("");
    const ok = await save(draft);
    setSaving(false);
    if (ok) setDraft(null);
    else setError("Couldn't save. Your edits are still here; try again.");
  };

  const unsaved = draft != null && JSON.stringify(cleanEdits(draft)) !== JSON.stringify(edits ?? {});

  const right = draft ? (
    <div style={{ display: "flex", gap: "var(--s-2)" }}>
      <button type="button" className="btn btn-sm" onClick={() => { setDraft(null); setError(""); }} disabled={saving}>
        Cancel
      </button>
      <button type="button" className="btn btn-sm btn-primary" onClick={finish} disabled={saving || tooLong || tooBig || !unsaved}>
        {saving ? "Saving…" : "Save"}
      </button>
    </div>
  ) : (
    <div style={{ display: "flex", gap: "var(--s-2)" }}>
      <button type="button" className="btn btn-sm" onClick={startEditing} disabled={loading || edits === null}>
        Edit
      </button>
      <button type="button" className="btn btn-sm" onClick={copy} disabled={loading}>
        {copied || "Copy"}
      </button>
    </div>
  );

  return (
    <main className="screen">
      <ScreenHeader title="About" back={owner === false ? "/settings/advanced" : owner === true ? "/settings/app" : "/settings"} stickyBack right={right} />
      {!draft && canSeeTechnical && (
        <>
          <Segmented options={[{ value: "general", label: "General" }, { value: "technical", label: "Technical" }]} value={view} onChange={pickView} />
          <div className="card list">
            <button type="button" className="row" onClick={copyAll} disabled={loading}>
              <span className="row-label">Copy full context</span>
              <span className="row-value" style={{ color: copiedAll === "Failed" ? "var(--danger)" : copiedAll ? "var(--accent)" : undefined }}>
                {copiedAll || "General + Technical"}
              </span>
            </button>
          </div>
        </>
      )}
      {error && <p role="alert" className="about-error">{error}</p>}
      {tooBig && <p role="alert" className="about-error">All your edits together are too long to save: shorten some.</p>}
      {loading ? (
        <p className="muted">Loading…</p>
      ) : draft ? (
        <AboutEditor view={activeView} draft={draft} setDraft={setDraft} defaults={defaults} />
      ) : (
        <>
          {edits === null && <p className="muted">Couldn&apos;t load your edits, so this is the built-in text.</p>}
          {activeView === "general" && !archived && <p className="muted">Couldn&apos;t load which trackers are hidden, so every tracker is listed.</p>}
          {activeView === "technical" && tech.map((s) => (
            <AboutAccordion key={s.key} title={s.title} edited={s.edited}>
              <TechBody text={s.text} />
            </AboutAccordion>
          ))}
          {activeView === "general" && sections.map((s) =>
            s.title === "General" ? (
              <section key={s.title} className="card pad about-section">
                <span className="label">
                  {s.title}
                  {s.items[0].edited && <span className="about-edited"> · edited</span>}
                </span>
                {s.items[0].text.split(/\n{2,}/).map((p, i) => <p key={i}>{p}</p>)}
              </section>
            ) : (
              <AboutAccordion key={s.title} title={s.title} count={s.items.length || undefined}>
                {s.items.length ? (
                  s.items.map((it, i) => (
                    <details key={`${i}-${it.head}`} className="about-item">
                      <summary>
                        <strong>{it.head}</strong>
                        {it.edited && <span className="about-edited"> · edited</span>}
                        <IconChevron />
                      </summary>
                      <p>{it.text}</p>
                    </details>
                  ))
                ) : (
                  <p className="about-acc-note">{s.note}</p>
                )}
              </AboutAccordion>
            ),
          )}
        </>
      )}
    </main>
  );
}

/** A section folded shut until tapped, so the page reads as a list of headings. */
function AboutAccordion({ title, edited, count, children }: { title: string; edited?: boolean; count?: number; children: ReactNode }) {
  return (
    <details className="card archived-acc about-acc">
      <summary>
        <span className="label">
          {title}
          {edited && <span className="about-edited"> · edited</span>}
        </span>
        {count != null && <span className="row-value" style={{ marginLeft: "auto", marginRight: "var(--s-2)" }}>{count}</span>}
        <IconChevron />
      </summary>
      <div className="about-section about-acc-body">{children}</div>
    </details>
  );
}

/** A Technical section: paragraphs, and runs of "- " lines as a list. */
function TechBody({ text }: { text: string }) {
  return text.split(/\n{2,}/).map((block, i) => {
    const ls = block.split("\n");
    return ls.every((l) => l.startsWith("- ")) ? (
      <ul key={i}>{ls.map((l, j) => <li key={j}>{l.slice(2)}</li>)}</ul>
    ) : (
      <p key={i}>{block}</p>
    );
  });
}

/** Every description of the current view as a text box: General, each tab and each kind of Watch tab; or each Technical section. */
function AboutEditor({
  view, draft, setDraft, defaults,
}: {
  view: View;
  draft: AboutEdits;
  setDraft: (fn: (d: AboutEdits | null) => AboutEdits | null) => void;
  defaults: Map<string, string>;
}) {
  const box = (key: string, label: string, rows: number) => {
    const text = draft[key] ?? "";
    const def = defaults.get(key) ?? "";
    const changed = text.trim() !== "" && text !== def;
    const max = maxFor(key);
    const over = text.length > max;
    const id = `about-${key}`;
    return (
      <div key={key} className="field about-field">
        <div className="field-label">
          <label htmlFor={id} className="about-field-name">{label}</label>
          {changed && (
            <button type="button" className="btn btn-sm about-reset" onClick={() => setDraft((d) => d && { ...d, [key]: def })}>
              Reset
            </button>
          )}
        </div>
        <textarea
          id={id}
          className="input"
          rows={rows}
          value={text}
          placeholder={def}
          onChange={(e) => {
            const v = e.target.value;
            setDraft((d) => d && { ...d, [key]: v });
          }}
          aria-invalid={over || undefined}
          aria-describedby={over ? `${id}-over` : undefined}
        />
        {over && (
          <span id={`${id}-over`} role="alert" className="about-error">
            {text.length.toLocaleString()} / {max.toLocaleString()} characters: shorten it to save.
          </span>
        )}
      </div>
    );
  };
  const rowsFor = (t: string) => Math.min(10, Math.max(3, Math.ceil(t.length / 45)));

  if (view === "technical") {
    return (
      <>
        <p className="muted about-hint">Edit any section. Reset or empty a box to go back to the built-in text.</p>
        <section className="card pad about-section">
          <span className="label">Technical</span>
          {ABOUT_TECHNICAL.map((t) => box(t.key, t.title, Math.min(20, Math.max(6, Math.ceil((draft[t.key] ?? t.text).length / 45)))))}
        </section>
      </>
    );
  }
  return (
    <>
      <p className="muted about-hint">Edit any description. Reset or empty a box to go back to the built-in text.</p>
      <section className="card pad about-section">
        <span className="label">General</span>
        {box(GENERAL_KEY, "General", Math.min(16, Math.max(6, Math.ceil((draft[GENERAL_KEY] ?? ABOUT_GENERAL).length / 45))))}
      </section>
      <section className="card pad about-section">
        <span className="label">Supported trackers</span>
        {ABOUT_TABS.map((t) => box(t.key, t.label, rowsFor(draft[t.key] ?? t.about)))}
      </section>
      <section className="card pad about-section">
        <span className="label">Watch tabs (one description per kind)</span>
        {(Object.keys(WATCH_KINDS) as WatchKind[]).map((k) => box(watchKey(k), WATCH_KINDS[k].label, rowsFor(draft[watchKey(k)] ?? WATCH_KINDS[k].about)))}
      </section>
    </>
  );
}
