"use client";

import { useState } from "react";
import { baseTags } from "@/lib/resumeBaseTags";
import { tagNames } from "@/lib/resumeTagNames";
import { bankSkillFor, skillEdited, type Draft } from "@/lib/resumeBuilder";
import { bankApi, type Bank } from "@/lib/resumeBankData";
import { editDraftSkills, type SkillEdit } from "@/lib/editDraftSkills";
import { showToast } from "@/lib/undo";
import { bankProblem } from "./bankProblem";
import b from "./builder.module.css";
import k from "./bank.module.css";
import r from "./resume.module.css";

const same = (a: string, c: string) => a.trim().toLowerCase() === c.trim().toLowerCase();

/**
 * The draft's skill lines, all of it editable for this resume: category and list, order, removal,
 * lines from the bank or brand new ones. Nothing here touches the bank except Save to bank.
 */
export function DraftSkills({ draft, bank, tag, change, hasSection }: {
  draft: Draft;
  bank: Bank;
  tag: string | null;
  change: (f: (d: Draft) => Draft) => void;
  hasSection: boolean;
}) {
  const [swap, setSwap] = useState<string | null>(null);
  const [adding, setAdding] = useState<"bank" | "new" | null>(null);
  const [fresh, setFresh] = useState({ category: "", body: "" });
  const [saving, setSaving] = useState<string | null>(null);
  if (draft.skills.length === 0 && !hasSection) return null;
  const edit = (e: SkillEdit) => change((d) => editDraftSkills(d, e));
  const bases = baseTags(bank.templates);
  const unused = bank.skillLines.filter((x) => !draft.skills.some((l) => bankSkillFor(l, bank)?.id === x.id));

  const saveToBank = async (key: string, category: string, body: string) => {
    setSaving(key);
    const res = await bankApi.addSkillLine(category.trim(), body.trim(), tag ? [tag] : []);
    setSaving(null);
    const problem = bankProblem(res, "That line is already in the bank.");
    if (problem) return showToast({ text: problem, tone: "error" });
    if (res.status === "saved" && res.id) edit({ op: "set", key, bankId: res.id });
  };

  return (
    <section className={`card ${k.entry}`} aria-label="Skills">
      <span className="label">Skills</span>
      {!hasSection && <p className={r.warn}>This template has no skills section, so these lines are left out.</p>}
      {draft.skills.length === 0 && <p className={r.note} style={{ margin: 0 }}>No skill lines on this resume.</p>}
      {draft.skills.map((l, i) => {
        const others = bank.skillLines.filter((x) => same(x.category, l.category) && !(x.category === l.category && x.body === l.body));
        const inBank = !!bankSkillFor(l, bank);
        const blank = !l.category.trim() || !l.body.trim();
        return (
          <div key={l.key} className={r.section}>
            <div className={b.skill}>
              <input
                className={`input ${b.skillCat}`}
                value={l.category}
                placeholder="Category"
                aria-label="Skill category"
                onChange={(e) => edit({ op: "set", key: l.key, category: e.target.value })}
              />
              <input
                className="input"
                value={l.body}
                placeholder="Skills, as they should read"
                aria-label={`${l.category || "New"} skills`}
                onChange={(e) => edit({ op: "set", key: l.key, body: e.target.value })}
              />
              <span className={k.row}>
                <button type="button" className="btn btn-sm btn-ghost" aria-label={`Move ${l.category} up`} disabled={i === 0} onClick={() => edit({ op: "move", key: l.key, dir: -1 })}>
                  Up
                </button>
                <button type="button" className="btn btn-sm btn-ghost" aria-label={`Move ${l.category} down`} disabled={i === draft.skills.length - 1} onClick={() => edit({ op: "move", key: l.key, dir: 1 })}>
                  Down
                </button>
                <button type="button" className="btn btn-sm btn-ghost" aria-expanded={swap === l.key} onClick={() => setSwap(swap === l.key ? null : l.key)}>
                  Swap
                </button>
                {l.origin && skillEdited(l) && (
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => edit({ op: "set", key: l.key, ...l.origin! })}>
                    Reset
                  </button>
                )}
                {!inBank && !blank && (
                  <button type="button" className="btn btn-sm btn-ghost" disabled={saving === l.key} onClick={() => saveToBank(l.key, l.category, l.body)}>
                    Save to bank
                  </button>
                )}
                <button type="button" className="btn btn-sm btn-ghost" aria-label={`Remove ${l.category} line from this resume`} onClick={() => edit({ op: "remove", key: l.key })}>
                  Remove
                </button>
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
                    <button key={o.id} type="button" className={b.pick} onClick={() => (edit({ op: "set", key: l.key, category: o.category, body: o.body, bankId: o.id }), setSwap(null))}>
                      {o.body}
                      <span className={b.pickMeta}>{tagNames(o.tags, bases) || "untagged"}</span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        );
      })}

      <div className={k.row}>
        <button type="button" className="btn btn-sm btn-ghost" aria-expanded={adding === "bank"} onClick={() => setAdding(adding === "bank" ? null : "bank")}>
          Add from bank
        </button>
        <button type="button" className="btn btn-sm btn-ghost" aria-expanded={adding === "new"} onClick={() => setAdding(adding === "new" ? null : "new")}>
          New category
        </button>
      </div>
      {adding === "bank" && (
        <div className={b.picker} role="listbox" aria-label="Bank skill lines">
          {unused.length === 0 ? (
            <p className={r.note} style={{ padding: "var(--s-2) var(--s-3)", margin: 0 }}>
              Every bank skill line is already here.
            </p>
          ) : (
            unused.map((o) => (
              <button key={o.id} type="button" className={b.pick} onClick={() => edit({ op: "add", category: o.category, body: o.body, bankId: o.id })}>
                <b>{o.category}:</b> {o.body}
                <span className={b.pickMeta}>{tagNames(o.tags, bases) || "untagged"}</span>
              </button>
            ))
          )}
        </div>
      )}
      {adding === "new" && (
        <form
          className={b.skill}
          onSubmit={(e) => {
            e.preventDefault();
            if (!fresh.category.trim() || !fresh.body.trim()) return;
            const hit = bank.skillLines.find((x) => x.category === fresh.category.trim() && x.body === fresh.body.trim());
            edit({ op: "add", category: fresh.category.trim(), body: fresh.body.trim(), bankId: hit?.id ?? null });
            setFresh({ category: "", body: "" });
            setAdding(null);
          }}
        >
          <input className="input" autoFocus value={fresh.category} placeholder="Category, e.g. Cloud" aria-label="New category" onChange={(e) => setFresh({ ...fresh, category: e.target.value })} />
          <input className="input" value={fresh.body} placeholder="AWS, GCP, Terraform" aria-label="Skills in the new category" onChange={(e) => setFresh({ ...fresh, body: e.target.value })} />
          <span className={k.row}>
            <button type="submit" className="btn btn-sm btn-primary" disabled={!fresh.category.trim() || !fresh.body.trim()}>
              Add
            </button>
          </span>
        </form>
      )}
    </section>
  );
}
