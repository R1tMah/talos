"use client";

// Resume Studio, slice 2: reads and writes for the bullet bank and the templates' LaTeX side.
// Writes go through the database functions, which log an actions row, so each gets an Undo
// toast. Errors carry ids and table names only, never a bullet, header or preamble.

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { readCalibration, type LineFitCalibration } from "./bulletFit/readCalibration";
import type { Json } from "./database.types";
import { isSubstringSearch } from "./resume";
import { readBaseSelection, type BankBulletRow, type BankEntryRow, type BaseSelection } from "./resumeBank";
import { dataChanged, showToast, undo, useDataChanged } from "./undo";

export type BankWrite =
  | { status: "saved"; id: string | null }
  | { status: "exists"; id: string | null }
  | { status: "not_found" }
  | { status: "invalid"; detail: string }
  | { status: "failed" };

export interface SkillLineRow {
  id: string;
  category: string;
  body: string;
  tags: string[];
  created_at: string;
}

export interface TemplateRow {
  id: string;
  name: string;
  /** resume_templates.tag_key; null for a template from before it (baseKey() then falls back). */
  tagKey: string | null;
  preambleTex: string;
  headerTex: string;
  /** The skills block's opening; '' means the default (SKILLS_OPEN). */
  skillsOpenTex: string;
  sectionOrder: string[];
  baseSelection: BaseSelection;
  baseText: string;
  /** Bounds on the bullet line width from bullets checked in Overleaf; null when uncalibrated. */
  lineFit: LineFitCalibration | null;
}

export interface Bank {
  entries: BankEntryRow[];
  bullets: BankBulletRow[];
  skillLines: SkillLineRow[];
  templates: TemplateRow[];
}

type Load<T> = { data: T | null; state: "loading" | "ready" | "failed"; reload: () => Promise<void> };

/**
 * The whole live bank and every live template. Bullets of a removed entry are left out (they
 * come back with the entry on Undo). Slice 3's builder reads the bank the same way.
 */
export async function loadBank(): Promise<Bank | null> {
  const db = createClient();
  const [e, b, s, t] = await Promise.all([
    db.from("resume_entries").select("id, kind, title, org, tech, dates_text, url, raw_tex, tags, created_at").is("deleted_at", null).order("created_at").order("id"),
    db.from("resume_bullets").select("id, entry_id, body, format, tags, source, created_at").is("deleted_at", null).order("created_at").order("id"),
    db.from("resume_skill_lines").select("id, category, body, tags, created_at").is("deleted_at", null).order("created_at").order("id"),
    // Every column, not a list: before 20261224130000 is applied there's no tag_key, and naming it
    // would fail the whole read (baseKey() falls back to the old rule meanwhile).
    db.from("resume_templates").select("*").is("deleted_at", null).order("created_at").order("name"),
  ]);
  if (e.error || b.error || s.error || t.error) return null;
  const live = new Set(e.data.map((x) => x.id));
  return {
    entries: e.data,
    bullets: b.data.filter((x) => live.has(x.entry_id)),
    skillLines: s.data,
    templates: t.data.map((r) => ({
      id: r.id,
      name: r.name,
      tagKey: r.tag_key ?? null,
      preambleTex: r.preamble_tex,
      headerTex: r.header_tex,
      skillsOpenTex: r.skills_open_tex,
      sectionOrder: r.section_order,
      baseSelection: readBaseSelection(r.base_selection),
      baseText: r.base_text ?? "",
      lineFit: readCalibration(r.line_fit),
    })),
  };
}

export function useResumeBank(): Load<Bank> {
  const [data, setData] = useState<Bank | null>(null);
  const [state, setState] = useState<Load<Bank>["state"]>("loading");
  const reload = useCallback(async () => {
    const bank = await loadBank();
    if (!bank) return setState("failed");
    setData(bank);
    setState("ready");
  }, []);
  useDataChanged(reload);
  useEffect(() => {
    reload();
  }, [reload]);
  return { data, state, reload };
}

function announce(text: string, actionId: string | null | undefined) {
  if (!actionId) return;
  showToast({ text, action: { label: "Undo", run: () => undo(actionId) } });
}

function parse(res: { data: Json | null; error: unknown }, toast?: string): BankWrite {
  const out = res.data as { status?: string; detail?: string; action_id?: string | null; row?: { id?: string } } | null;
  if (res.error || !out) return { status: "failed" };
  const id = out.row?.id ?? null;
  if (out.status === "saved") {
    if (toast) announce(toast, out.action_id);
    // Every open bank view reloads (the same event Undo sends).
    if (out.action_id) dataChanged();
    return { status: "saved", id };
  }
  if (out.status === "exists") return { status: "exists", id };
  if (out.status === "not_found") return { status: "not_found" };
  if (out.status === "invalid") return { status: "invalid", detail: out.detail ?? "Invalid" };
  return { status: "failed" };
}

export interface EntryFields {
  title: string;
  org: string;
  tech: string;
  dates_text: string;
  url: string;
  raw_tex: string;
  tags: string[];
}

export interface BulletHit {
  bulletId: string;
  entryId: string;
  kind: string;
  title: string | null;
  org: string | null;
  format: string;
  tags: string[];
  snippet: string;
}

export type BulletSearch = { status: "ok"; total: number; matches: number; hits: BulletHit[] } | { status: "failed" };

const db = () => createClient();

export const bankApi = {
  addEntry: async (kind: string, f: EntryFields) =>
    parse(await db().rpc("add_resume_entry", {
      p_kind: kind, p_title: f.title, p_org: f.org, p_tech: f.tech, p_dates_text: f.dates_text, p_url: f.url, p_raw_tex: f.raw_tex, p_tags: f.tags,
    }), "Added: bank entry"),

  updateEntry: async (id: string, f: EntryFields) =>
    parse(await db().rpc("update_resume_entry", {
      p_id: id, p_title: f.title, p_org: f.org, p_tech: f.tech, p_dates_text: f.dates_text, p_url: f.url, p_raw_tex: f.raw_tex, p_tags: f.tags,
    }), "Saved: bank entry"),

  deleteEntry: async (id: string) => parse(await db().rpc("delete_resume_entry", { p_id: id }), "Removed: bank entry"),

  /**
   * Save to bank: inserts a new bullet, never overwrites. 'exists' when the same text is already
   * under that entry. source 'manual' for a bullet typed on the bank screen, 'bank' from the builder.
   */
  saveBullet: async (entryId: string, body: string, format: string, tags: string[], source: "bank" | "manual" = "bank") =>
    parse(await db().rpc("save_bullet_to_bank", { p_entry_id: entryId, p_body: body, p_format: format, p_tags: tags, p_source: source }), "Saved to bank"),

  updateBullet: async (id: string, body: string, format: string, tags: string[]) =>
    parse(await db().rpc("update_resume_bullet", { p_id: id, p_body: body, p_format: format, p_tags: tags }), "Saved: bank bullet"),

  deleteBullet: async (id: string) => parse(await db().rpc("delete_resume_bullet", { p_id: id }), "Removed: bank bullet"),

  addSkillLine: async (category: string, body: string, tags: string[]) =>
    parse(await db().rpc("add_skill_line", { p_category: category, p_body: body, p_tags: tags }), "Added: skill line"),

  updateSkillLine: async (id: string, category: string, body: string, tags: string[]) =>
    parse(await db().rpc("update_skill_line", { p_id: id, p_category: category, p_body: body, p_tags: tags }), "Saved: skill line"),

  deleteSkillLine: async (id: string) => parse(await db().rpc("delete_skill_line", { p_id: id }), "Removed: skill line"),

  /** Fields left undefined keep their value. Preamble, header and skills opening are saved exactly as typed. */
  updateTemplate: async (
    t: Pick<TemplateRow, "id" | "name">,
    f: { name?: string; preambleTex?: string; headerTex?: string; skillsOpenTex?: string; sectionOrder?: string[]; baseSelection?: BaseSelection; baseText?: string },
  ) =>
    parse(await db().rpc("update_resume_template", {
      p_id: t.id,
      p_name: f.name ?? null,
      p_preamble_tex: f.preambleTex ?? null,
      p_header_tex: f.headerTex ?? null,
      p_skills_open_tex: f.skillsOpenTex ?? null,
      p_section_order: f.sectionOrder ?? null,
      p_base_selection: (f.baseSelection ?? null) as Json | null,
      p_base_text: f.baseText ?? null,
    }), `Saved: ${f.name ?? t.name} template`),

  /** A template's line-fit calibration; null clears it. */
  setLineFit: async (t: Pick<TemplateRow, "id" | "name">, lineFit: LineFitCalibration | null) =>
    parse(await db().rpc("set_resume_template_line_fit", { p_id: t.id, p_line_fit: (lineFit ?? null) as Json | null }),
      lineFit ? `Saved: ${t.name} line width` : `Reset: ${t.name} line width`),

  /** Add template: a copy of an existing one under a new name, or a blank one (sourceId null). It gets its own tag key. */
  addTemplate: async (sourceId: string | null, name: string) =>
    parse(await db().rpc("add_resume_template", { p_source_id: sourceId, p_name: name }), `Added: ${name.trim()} template`),

  /** Remove a template (a soft delete, with Undo). Bank items keep its tag; its toggle goes. */
  removeTemplate: async (t: Pick<TemplateRow, "id" | "name">) =>
    parse(await db().rpc("remove_resume_template", { p_id: t.id }), `Removed: ${t.name} template`),

  searchBullets: async (q: string): Promise<BulletSearch> => {
    const { data, error } = await db().rpc("search_resume_bullets", { p_q: q, p_substring: isSubstringSearch(q) });
    const out = data as { total?: number; matches?: number; results?: Record<string, unknown>[] } | null;
    if (error || !out || !Array.isArray(out.results)) return { status: "failed" };
    const s = (v: unknown) => (typeof v === "string" ? v : null);
    return {
      status: "ok",
      total: out.total ?? 0,
      matches: out.matches ?? 0,
      hits: out.results.map((r) => ({
        bulletId: s(r.bullet_id) ?? "",
        entryId: s(r.entry_id) ?? "",
        kind: s(r.kind) ?? "",
        title: s(r.title),
        org: s(r.org),
        format: s(r.format) ?? "plain",
        tags: Array.isArray(r.tags) ? r.tags.filter((t): t is string => typeof t === "string") : [],
        snippet: s(r.snippet) ?? "",
      })),
    };
  },
};
