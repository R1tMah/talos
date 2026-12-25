"use client";

import { useState } from "react";
import { Sheet } from "@/components/FormSheet";
import type { Contact } from "@/lib/contacts/Contact";
import { CONTACT_KINDS } from "@/lib/contacts/CONTACT_KINDS";
import { contactFieldsFrom, type ContactForm } from "@/lib/contacts/contactFieldsFrom";
import { contactsApi } from "@/lib/contacts/contactsApi";
import { contactSubtitle } from "@/lib/contacts/contactSubtitle";
import { contactWriteProblem } from "@/lib/contacts/contactWriteProblem";
import { findDuplicateContacts, type DuplicateContact } from "@/lib/contacts/findDuplicateContacts";
import s from "./contacts.module.css";

const blank: ContactForm = { name: "", organization: "", role: "", kind: "", email: "", phone: "", link: "", notes: "" };

/**
 * Add a contact, or edit one (`contact`). Before adding, contacts that may be the same person
 * (`others`, archived ones included) are offered first: "Use" opens that one, and Add anyway
 * still adds. Nothing is ever merged.
 */
export function ContactSheet({ contact, others = [], onClose, onSaved, onUse }: {
  contact?: Contact;
  others?: readonly Contact[];
  onClose: () => void;
  /** The new contact's id when one was added. */
  onSaved: (newId: string | null) => void;
  onUse?: (id: string) => void;
}) {
  const [form, setForm] = useState<ContactForm>(() =>
    contact
      ? {
        name: contact.name, organization: contact.organization ?? "", role: contact.role ?? "", kind: contact.kind ?? "",
        email: contact.email ?? "", phone: contact.phone ?? "", link: contact.link ?? "", notes: contact.notes ?? "",
      }
      : blank,
  );
  const [dupes, setDupes] = useState<DuplicateContact[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof ContactForm) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const save = async (anyway = false) => {
    setError(null);
    const fields = contactFieldsFrom(form);
    if (!fields.name) return setError("Give them a name.");
    if (!contact && !anyway) {
      const found = findDuplicateContacts(fields, others);
      if (found.length) return setDupes(found);
    }
    setBusy(true);
    const w = contact ? await contactsApi.update(contact.id, fields) : await contactsApi.add(fields);
    setBusy(false);
    if (w.status !== "saved") return setDupes(null), setError(contactWriteProblem(w));
    const id = (w.row as { id?: string } | null)?.id ?? null;
    onSaved(contact ? null : id);
  };

  if (dupes) {
    return (
      <Sheet title="Already in your contacts?" onClose={onClose}>
        <p className="sheet-intro">{dupes.length === 1 ? "This contact may be the same person." : "These contacts may be the same person."}</p>
        <div className={s.dupes}>
          {dupes.map(({ contact: c, sameEmail }) => (
            <div key={c.id} className={`card pad ${s.item}`}>
              <span className={s.itemText}>
                <span className={s.name}>{c.name}{c.archived ? " (archived)" : ""}</span>
                <span className={s.meta}>{[contactSubtitle(c), sameEmail ? "Same email" : ""].filter(Boolean).join(" · ") || "Same name"}</span>
              </span>
              <button type="button" className="btn btn-sm" onClick={() => onUse?.(c.id)}>Use {c.name}</button>
            </div>
          ))}
        </div>
        {error && <p className={s.error} role="alert">{error}</p>}
        <div className={s.actions} style={{ justifyContent: "flex-end", marginTop: "var(--s-3)" }}>
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setDupes(null)}>Back</button>
          <button type="button" className="btn" disabled={busy} onClick={() => void save(true)}>{busy ? "Adding…" : "Add anyway"}</button>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet title={contact ? "Edit contact" : "Add contact"} onClose={onClose}>
      <form className="form" noValidate onSubmit={(e) => (e.preventDefault(), void save())}>
        <label className="field full">
          <span className="label">Name</span>
          <input className="input" value={form.name} maxLength={200} autoFocus={!contact} onChange={set("name")} />
        </label>
        <label className="field">
          <span className="label">Organization</span>
          <input className="input" value={form.organization} maxLength={200} onChange={set("organization")} />
        </label>
        <label className="field">
          <span className="label">Role</span>
          <input className="input" value={form.role} maxLength={200} onChange={set("role")} />
        </label>
        <label className="field">
          <span className="label">Kind</span>
          <select className="input" value={form.kind} onChange={set("kind")}>
            <option value="">None</option>
            {CONTACT_KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
          </select>
        </label>
        <label className="field">
          <span className="label">Email</span>
          <input className="input" type="email" inputMode="email" autoComplete="off" value={form.email} maxLength={320} onChange={set("email")} />
        </label>
        <label className="field">
          <span className="label">Phone</span>
          <input className="input" type="tel" autoComplete="off" value={form.phone} maxLength={50} onChange={set("phone")} />
        </label>
        <label className="field">
          <span className="label">Link</span>
          <input className="input" inputMode="url" autoComplete="off" placeholder="Profile or website" value={form.link} maxLength={2048} onChange={set("link")} />
        </label>
        <label className="field full">
          <span className="label">Notes</span>
          <textarea className="input" rows={5} value={form.notes} maxLength={20000} onChange={set("notes")} />
        </label>
        <p className={`field full ${s.note}`}>Optional. Notes are private: shown only on this contact’s page.</p>
        {error && <p className={`field full ${s.error}`} role="alert">{error}</p>}
        <div className={`field full ${s.actions}`}>
          <button type="submit" className="btn" disabled={busy}>{busy ? "Saving…" : contact ? "Save" : "Add"}</button>
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Sheet>
  );
}
