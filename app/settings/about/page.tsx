"use client";

import { useEffect, useMemo, useState } from "react";
import { ScreenHeader } from "@/components/ui";
import {
  ABOUT_GENERAL, ABOUT_MAX, ABOUT_TABS, GENERAL_KEY, WATCH_KINDS,
  aboutDefaults, aboutSections, aboutText, cleanEdits, watchKey,
  type AboutEdits, type AboutWatchTab,
} from "@/lib/about";
import { useAboutEdits } from "@/lib/aboutData";
import { useArchivedTabs } from "@/lib/archivedTabs";
import type { WatchKind } from "@/lib/watch/types";
import { createClient } from "@/utils/supabase/client";

/**
 * Settings > About: what Talos is and everything in it, built from lib/about.ts plus live data.
 * Edit turns every description into a text box; Save stores only what differs from the
 * built-in text (public.about_edits), and an emptied box goes back to the built-in text.
 */
export default function AboutPage() {
  const { archived, failed: archivedFailed } = useArchivedTabs();
  const { edits, save } = useAboutEdits();
  const [watch, setWatch] = useState<AboutWatchTab[] | null | undefined>(undefined);
  const [copied, setCopied] = useState<"" | "Copied" | "Failed">("");
  // Every editable key → its text in the boxes, while editing.
  const [draft, setDraft] = useState<AboutEdits | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    createClient().from("watch_sources").select("title, kind, enabled").order("position").order("created_at")
      .then(({ data, error }) => setWatch(error ? null : data.map((r) => ({ title: r.title, kind: r.kind as WatchKind, enabled: r.enabled }))));
  }, []);

  const loading = (archived == null && !archivedFailed) || watch === undefined || edits === undefined;
  const sections = useMemo(() => aboutSections(archived ?? new Set(), watch ?? null, edits ?? {}), [archived, watch, edits]);
  const defaults = useMemo(() => aboutDefaults(), []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(aboutText(sections));
      setCopied("Copied");
    } catch {
      setCopied("Failed");
    }
    setTimeout(() => setCopied(""), 2000);
  };

  const startEditing = () => {
    setError("");
    setDraft(Object.fromEntries([...defaults].map(([k, def]) => [k, edits?.[k] ?? def])));
  };

  const tooLong = draft ? Object.values(draft).some((t) => t.length > ABOUT_MAX) : false;

  const finish = async () => {
    if (!draft || tooLong) return;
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
      <button type="button" className="btn btn-sm btn-primary" onClick={finish} disabled={saving || tooLong || !unsaved}>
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
      <ScreenHeader title="About" back="/settings" stickyBack right={right} />
      {error && <p role="alert" className="about-error">{error}</p>}
      {loading ? (
        <p className="muted">Loading…</p>
      ) : draft ? (
        <AboutEditor draft={draft} setDraft={setDraft} defaults={defaults} />
      ) : (
        <>
          {edits === null && <p className="muted">Couldn&apos;t load your edits, so this is the built-in text.</p>}
          {!archived && <p className="muted">Couldn&apos;t load which tabs are archived, so every tab is listed.</p>}
          {sections.map((s) => (
            <section key={s.title} className="card pad about-section">
              <span className="label">
                {s.title}
                {s.title === "General" && s.items[0].edited && <span className="about-edited"> · edited</span>}
              </span>
              {s.title === "General" ? (
                s.items[0].text.split(/\n{2,}/).map((p, i) => <p key={i}>{p}</p>)
              ) : s.items.length ? (
                <ul>
                  {s.items.map((it, i) => (
                    <li key={`${i}-${it.head}`}>
                      <strong>{it.head}</strong>
                      {it.edited && <span className="about-edited"> · edited</span>}: {it.text}
                    </li>
                  ))}
                </ul>
              ) : (
                <p>{s.note}</p>
              )}
            </section>
          ))}
        </>
      )}
    </main>
  );
}

/** Every description as a text box: General, each tab, and each kind of Watch tab. */
function AboutEditor({
  draft, setDraft, defaults,
}: {
  draft: AboutEdits;
  setDraft: (fn: (d: AboutEdits | null) => AboutEdits | null) => void;
  defaults: Map<string, string>;
}) {
  const box = (key: string, label: string, rows: number) => {
    const text = draft[key] ?? "";
    const def = defaults.get(key) ?? "";
    const changed = text.trim() !== "" && text !== def;
    const over = text.length > ABOUT_MAX;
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
            {text.length.toLocaleString()} / {ABOUT_MAX.toLocaleString()} characters: shorten it to save.
          </span>
        )}
      </div>
    );
  };
  const rowsFor = (t: string) => Math.min(10, Math.max(3, Math.ceil(t.length / 45)));

  return (
    <>
      <p className="muted about-hint">Edit any description. Reset or empty a box to go back to the built-in text.</p>
      <section className="card pad about-section">
        <span className="label">General</span>
        {box(GENERAL_KEY, "General", Math.min(16, Math.max(6, Math.ceil((draft[GENERAL_KEY] ?? ABOUT_GENERAL).length / 45))))}
      </section>
      <section className="card pad about-section">
        <span className="label">Tabs currently supported</span>
        {ABOUT_TABS.map((t) => box(t.key, t.label, rowsFor(draft[t.key] ?? t.about)))}
      </section>
      <section className="card pad about-section">
        <span className="label">Watch tabs (one description per kind)</span>
        {(Object.keys(WATCH_KINDS) as WatchKind[]).map((k) => box(watchKey(k), WATCH_KINDS[k].label, rowsFor(draft[watchKey(k)] ?? WATCH_KINDS[k].about)))}
      </section>
    </>
  );
}
