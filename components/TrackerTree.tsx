"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { MarkedText } from "@/components/MarkedText";
import { searchTrackerSections, type SectionHit, type TrackerHit } from "@/lib/searchTrackerSections";
import type { PickerSection } from "@/lib/trackerPickerSections";
import css from "./TrackerTree.module.css";

type Item = { id: string; hit: SectionHit; tracker?: TrackerHit };

const toggled = (set: ReadonlySet<string>, key: string, on = !set.has(key)) => {
  const next = new Set(set);
  if (on) next.add(key);
  else next.delete(key);
  return next;
};

/**
 * Every tracker the user has, as a tree of where each is now (lib/trackerPickerSections.ts) that
 * drops down under a search field: in the sheet's flow, so it pushes what's below rather than
 * covering it, and stays open while sections open and trackers are picked, until Escape or the
 * toggle closes it. Sections start closed; picking a tracker checks it. While searching, sections with
 * matches open and the rest hide, and the user's own open/closed choices come back when the field
 * is cleared. Picking keeps the query, so several can be picked in a row.
 */
export function TrackerTree({ sections, picked, onToggle, startOpen = false }: {
  sections: PickerSection[];
  /** Show the tree before the field is touched (a new group, with nothing picked yet). */
  startOpen?: boolean;
  picked: ReadonlySet<string>;
  onToggle: (card: string, on: boolean) => void;
}) {
  const base = useId();
  const input = useRef<HTMLInputElement>(null);
  const focusNext = useRef<string | null>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  // Sections closed during this search; a new query opens every match again.
  const [shut, setShut] = useState<ReadonlySet<string>>(() => new Set());
  const [active, setActive] = useState<string | null>(null);
  const [browsing, setBrowsing] = useState(startOpen);

  const hits = searchTrackerSections(sections, query);
  const searching = hits !== null;
  const shown = hits ?? sections.map((section) => ({ section, marks: [], trackers: section.trackers.map((tracker) => ({ tracker, marks: [], rank: 0 })) }));
  const isOpen = (key: string) => (searching ? !shut.has(key) : open.has(key));
  const treeShown = browsing || searching;
  const items: Item[] = !treeShown ? [] : shown.flatMap((hit) => [
    { id: `s:${hit.section.key}`, hit },
    ...(isOpen(hit.section.key) ? hit.trackers.map((tracker) => ({ id: `t:${tracker.tracker.id}`, hit, tracker })) : []),
  ]);
  const current = items.find((i) => i.id === active) ?? items[0];
  const matchCount = hits?.reduce((n, h) => n + h.trackers.length, 0) ?? 0;
  const domId = (id: string) => `${base}-${id}`;

  useEffect(() => {
    if (!focusNext.current) return;
    document.getElementById(domId(focusNext.current))?.focus();
    focusNext.current = null;
  });

  function focus(item: Item | { id: string } | undefined) {
    if (!item) return;
    setActive(item.id);
    // An item that isn't rendered yet (its tree or section is opening) takes focus after the render.
    const el = document.getElementById(domId(item.id));
    if (el) el.focus();
    else focusNext.current = item.id;
  }

  function setSection(key: string, on: boolean) {
    if (searching) setShut((s) => toggled(s, key, !on));
    else setOpen((s) => toggled(s, key, on));
  }

  function search(next: string) {
    setQuery(next);
    setShut(new Set());
    if (next) setBrowsing(true);
  }

  /** Clears the search, then closes the tree; false when there was neither, so the sheet can close. */
  function escape() {
    if (query) search("");
    else if (browsing) setBrowsing(false);
    else return false;
    input.current?.focus();
    return true;
  }

  function pick(t: TrackerHit) {
    onToggle(t.tracker.id, !picked.has(t.tracker.id));
  }

  function onTreeKey(e: KeyboardEvent) {
    const i = items.indexOf(current);
    const item = items[i];
    if (!item) return;
    const sectionOpen = !item.tracker && isOpen(item.hit.section.key);
    switch (e.key) {
      case "ArrowDown":
        focus(items[i + 1]);
        break;
      case "ArrowUp":
        if (i === 0) input.current?.focus();
        else focus(items[i - 1]);
        break;
      case "Home":
        focus(items[0]);
        break;
      case "End":
        focus(items[items.length - 1]);
        break;
      case "ArrowRight":
        if (item.tracker) return;
        if (sectionOpen) focus(items[i + 1]?.tracker ? items[i + 1] : undefined);
        else setSection(item.hit.section.key, true);
        break;
      case "ArrowLeft":
        if (item.tracker) focus(items.find((x) => !x.tracker && x.hit === item.hit));
        else if (sectionOpen) setSection(item.hit.section.key, false);
        break;
      case "Enter":
      case " ":
        if (item.tracker) pick(item.tracker);
        else setSection(item.hit.section.key, !sectionOpen);
        break;
      case "Escape":
        if (!escape()) return;
        e.stopPropagation();
        break;
      default:
        // Typing in the tree goes on typing in the search.
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) input.current?.focus();
        return;
    }
    e.preventDefault();
  }

  const status = !searching ? "" : matchCount ? `${matchCount} tracker${matchCount === 1 ? "" : "s"} match` : "No trackers match";

  return (
    <div className={css.picker}>
      <div className={css.box}>
      <input
        ref={input}
        className="input"
        type="search"
        enterKeyHint="search"
        role="combobox"
        aria-label="Search trackers"
        aria-haspopup="tree"
        aria-expanded={treeShown}
        aria-controls={`${base}-tree`}
        placeholder="Add trackers…"
        autoComplete="off"
        value={query}
        onChange={(e) => search(e.target.value)}
        onClick={() => setBrowsing(true)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setBrowsing(true);
            if (shown[0]) focus({ id: `s:${shown[0].section.key}` });
          } else if (e.key === "Enter") {
            // Enter picks the best match; it must never submit the sheet.
            e.preventDefault();
            const best = hits?.[0]?.trackers[0];
            if (best) pick(best);
          } else if (e.key === "Escape" && escape()) {
            e.preventDefault();
            e.stopPropagation();
          }
        }}
      />
      <button type="button" className={css.toggle} tabIndex={-1} aria-label={treeShown ? "Hide trackers" : "Show all trackers"}
        aria-expanded={treeShown} aria-controls={`${base}-tree`}
        onClick={() => { if (treeShown) { search(""); setBrowsing(false); } else setBrowsing(true); }}>
        <span aria-hidden="true">›</span>
      </button>
      </div>
      <span className="visually-hidden" role="status">{status}</span>
      {searching && !matchCount && <p className={`faint ${css.empty}`}>No trackers match “{query.trim()}”</p>}
      {items.length > 0 && (
        <ul id={`${base}-tree`} role="tree" aria-label="Trackers" aria-multiselectable="true" className={css.tree} onKeyDown={onTreeKey}>
          {shown.map((hit, si) => {
            const { section } = hit;
            const expanded = isOpen(section.key);
            const pickedHere = section.trackers.filter((t) => picked.has(t.id)).length;
            const id = `s:${section.key}`;
            return (
              <li key={section.key} id={domId(id)} role="treeitem" aria-level={1} aria-setsize={shown.length} aria-posinset={si + 1}
                aria-expanded={expanded} aria-label={`${section.label}, ${hit.trackers.length} tracker${hit.trackers.length === 1 ? "" : "s"}${pickedHere ? `, ${pickedHere} picked` : ""}`}
                tabIndex={current?.id === id ? 0 : -1} className={css.section} onFocus={(e) => { if (e.target === e.currentTarget) setActive(id); }}>
                <div className={css.row} onMouseDown={(e) => { if (document.activeElement === input.current) e.preventDefault(); }} onClick={() => { setActive(id); setSection(section.key, !expanded); }}>
                  <span className={css.chevron} aria-hidden="true">›</span>
                  <span className={css.sectionName}><MarkedText text={section.label} marks={hit.marks} className={css.mark} /></span>
                  <span className={css.count}>{hit.trackers.length}</span>
                  {pickedHere > 0 && <span className={css.picked}>{pickedHere} picked</span>}
                </div>
                {expanded && (
                  <ul role="group">
                    {hit.trackers.map((t, ti) => {
                      const on = picked.has(t.tracker.id);
                      const tid = `t:${t.tracker.id}`;
                      return (
                        <li key={t.tracker.id} id={domId(tid)} role="treeitem" aria-level={2} aria-setsize={hit.trackers.length} aria-posinset={ti + 1}
                          aria-checked={on} tabIndex={current?.id === tid ? 0 : -1} className={css.tracker}
                          // While the search field has focus, tapping a result keeps it (and a phone's keyboard) up.
                          onMouseDown={(e) => { if (document.activeElement === input.current) e.preventDefault(); }}
                          onFocus={() => setActive(tid)}
                          onClick={() => { setActive(tid); pick(t); }}>
                          <span className={css.check} aria-hidden="true">{on ? "✓" : ""}</span>
                          <span className={css.title}>
                            <span><MarkedText text={t.tracker.title} marks={t.marks} className={css.mark} /></span>
                            {on && t.tracker.from && <span className="cell-sub">Moves here from {t.tracker.from}</span>}
                            {!on && section.own && <span className="cell-sub">Goes back on your dashboard</span>}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
