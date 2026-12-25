"use client";

import { useCallback, useEffect, useMemo, useState, type ChangeEvent } from "react";
import { Sheet } from "@/components/FormSheet";
import { LoadFailed } from "@/components/LoadFailed";
import { Tag } from "@/components/ui";
import type { Contact, ContactListItem, OpportunityContact } from "@/lib/contacts/Contact";
import { contactsApi } from "@/lib/contacts/contactsApi";
import { contactSubtitle } from "@/lib/contacts/contactSubtitle";
import { findDuplicateContacts, type DuplicateContact } from "@/lib/contacts/findDuplicateContacts";
import { jobContactPickerRows } from "@/lib/contacts/jobContactPickerRows";
import { jobContactWriteError } from "@/lib/contacts/jobContactWriteError";
import { loadContacts } from "@/lib/contacts/loadContacts";
import type { JobTarget } from "@/lib/resumeData";
import { revertAll, showToast } from "@/lib/undo";
import s from "@/components/resume/resume.module.css";

type Draft = { name: string; role: string; organization: string };

/**
 * "Add contact" on a job: the user's existing contacts first, searchable, so the same person is
 * linked rather than added twice; then "New contact" with the job's organization filled in. A new
 * contact that may already exist (same name, or same email) offers the existing one first.
 */
export function AddJobContactSheet({ job, linked, onClose }: { job: JobTarget; linked: OpportunityContact[]; onClose: () => void }) {
  const [all, setAll] = useState<ContactListItem[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [step, setStep] = useState<{ to: "list" } | { to: "new"; draft: Draft } | { to: "duplicates"; draft: Draft; matches: DuplicateContact[] }>({ to: "list" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadFailed(false);
    const r = await loadContacts();
    if (r.status === "ready") setAll(r.data);
    else setLoadFailed(true);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const linkedIds = useMemo(() => new Set(linked.map((l) => l.contact.id)), [linked]);
  const rows = all ? jobContactPickerRows(all, linkedIds, query) : [];

  const linkExisting = async (c: Contact) => {
    setBusy(true);
    setError(null);
    const w = await contactsApi.link(c.id, job.id);
    setBusy(false);
    if (w.status === "already_linked") {
      showToast({ text: "Already linked to this job." });
      return onClose();
    }
    if (w.status !== "saved") return setError(jobContactWriteError(w));
    onClose();
  };

  const create = async (d: Draft) => {
    setBusy(true);
    setError(null);
    const added = await contactsApi.add({ name: d.name, role: d.role, organization: d.organization });
    const id = added.status === "saved" ? (added.row as { id?: string } | null)?.id : undefined;
    if (added.status !== "saved" || !id || !added.actionId) {
      setBusy(false);
      return setError(jobContactWriteError(added) ?? "Couldn’t save. Try again.");
    }
    const linkedNow = await contactsApi.link(id, job.id);
    setBusy(false);
    if (linkedNow.status !== "saved" || !linkedNow.actionId) {
      // The contact was added (its own Undo toast is showing): let them link it from the list.
      setError("The contact was added, but couldn’t be linked to this job. Pick it from the list to try again.");
      setQuery(d.name);
      setStep({ to: "list" });
      return void load();
    }
    // One Undo for both: the link first, then the new contact.
    const ids = [linkedNow.actionId, added.actionId];
    showToast({ text: "Contact added to this job", action: { label: "Undo", run: () => void revertAll(ids, ids[0], "contact added to this job") } });
    onClose();
  };

  const save = (d: Draft) => {
    const name = d.name.trim();
    if (!name) return setError("Give the contact a name.");
    const draft = { name, role: d.role.trim(), organization: d.organization.trim() };
    const matches = findDuplicateContacts(draft, (all ?? []).map((i) => i.contact));
    if (matches.length) return (setError(null), setStep({ to: "duplicates", draft, matches }));
    void create(draft);
  };

  const errorLine = error && (
    <p className={s.error} role="alert">
      {error}
    </p>
  );

  const person = (c: Contact) => {
    const sub = contactSubtitle(c);
    return (
      <span style={{ flex: "1 1 12rem", minWidth: 0, display: "flex", flexDirection: "column", padding: "var(--s-2) 0" }}>
        <span style={{ overflowWrap: "anywhere" }}>{c.name}</span>
        {sub && <span className={s.meta}>{sub}</span>}
      </span>
    );
  };

  if (step.to === "duplicates") {
    const { draft, matches } = step;
    return (
      <Sheet title="Already in your contacts?" onClose={onClose}>
        <p className="sheet-intro">{matches.length > 1 ? "These contacts look like the one you’re adding." : "This contact looks like the one you’re adding."} Link the existing one, or add a new contact anyway.</p>
        <div>
          {matches.map(({ contact: c }) => (
            <div key={c.id} className={s.fileRow}>
              {person(c)}
              {c.archived && <Tag tone="tag-outline">Archived</Tag>}
              {linkedIds.has(c.id) ? (
                <span className={s.meta}>Linked</span>
              ) : (
                <button type="button" className="btn btn-sm" disabled={busy} aria-label={`Use ${c.name}`} onClick={() => linkExisting(c)}>
                  Use this contact
                </button>
              )}
            </div>
          ))}
        </div>
        {errorLine}
        <div className="sheet-actions">
          <button type="button" className="btn" disabled={busy} onClick={() => setStep({ to: "new", draft })}>
            Back
          </button>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => create(draft)}>
            Add new contact
          </button>
        </div>
      </Sheet>
    );
  }

  if (step.to === "new") {
    const { draft } = step;
    const set = (k: keyof Draft) => (e: ChangeEvent<HTMLInputElement>) => setStep({ to: "new", draft: { ...draft, [k]: e.target.value } });
    return (
      <Sheet title="New contact" onClose={onClose}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save(draft);
          }}
        >
          <div className="form">
            <label className="field full">
              <span className="field-label">
                <span className="label">Name</span>
              </span>
              <input className="input" value={draft.name} onChange={set("name")} autoFocus maxLength={200} required />
            </label>
            <label className="field full">
              <span className="field-label">
                <span className="label">Role</span>
              </span>
              <input className="input" value={draft.role} onChange={set("role")} maxLength={200} placeholder="Optional" />
            </label>
            <label className="field full">
              <span className="field-label">
                <span className="label">Organization</span>
              </span>
              <input className="input" value={draft.organization} onChange={set("organization")} maxLength={200} placeholder="Optional" />
            </label>
          </div>
          {errorLine}
          <div className="sheet-actions">
            <button type="button" className="btn" disabled={busy} onClick={() => (setError(null), setStep({ to: "list" }))}>
              Back
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy || !draft.name.trim()}>
              Add and link
            </button>
          </div>
        </form>
      </Sheet>
    );
  }

  return (
    <Sheet title="Add contact" onClose={onClose}>
      <div className={s.section}>
        <input className="input" type="search" aria-label="Search contacts" placeholder="Search your contacts" value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />
        {!all ? (
          loadFailed ? <LoadFailed message="Couldn’t load your contacts." onRetry={load} /> : <p className={s.note}>Loading…</p>
        ) : all.length === 0 ? (
          <p className={s.note}>No contacts yet.</p>
        ) : rows.length === 0 ? (
          <p className={s.note}>No contacts match.</p>
        ) : (
          <div>
            {rows.map(({ item: { contact: c }, linked: isLinked }) => (
              <div key={c.id} className={s.fileRow}>
                {person(c)}
                {isLinked ? (
                  <span className={s.meta}>Linked</span>
                ) : (
                  <button type="button" className="btn btn-sm" disabled={busy} aria-label={`Link ${c.name}`} onClick={() => linkExisting(c)}>
                    Link
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
        {errorLine}
      </div>
      <div className="sheet-actions">
        <button
          type="button"
          className="btn btn-primary"
          disabled={!all || busy}
          onClick={() => (setError(null), setStep({ to: "new", draft: { name: query.trim(), role: "", organization: job.company } }))}
        >
          New contact
        </button>
      </div>
    </Sheet>
  );
}
