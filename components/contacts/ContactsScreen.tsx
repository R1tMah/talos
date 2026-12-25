"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { ExportButton } from "@/components/ExportButton";
import { IconPlus } from "@/components/Icons";
import { LoadFailed } from "@/components/LoadFailed";
import { PageSkeleton } from "@/components/Skeleton";
import { ArchiveButton, ArchivedBar } from "@/components/TabArchive";
import { ScreenHeader, Segmented } from "@/components/ui";
import { filterContacts } from "@/lib/contacts/filterContacts";
import { loadContacts } from "@/lib/contacts/loadContacts";
import { useContactLoad } from "@/lib/contacts/useContactLoad";
import { logicalToday } from "@/lib/date";
import { ContactRow } from "./ContactRow";
import { ContactSheet } from "./ContactSheet";
import s from "./contacts.module.css";

/**
 * Contacts (/tabs/contacts): the people the user added by hand, by name, each with when they
 * last talked and the follow-up set, if any. Search covers name, organization, role and notes;
 * archived contacts are under Archived. On a database without contacts it says so in one line.
 */
export function ContactsScreen() {
  const router = useRouter();
  const load = useCallback(() => loadContacts(), []);
  const { result, stale, reload } = useContactLoad(load);
  const [query, setQuery] = useState("");
  const [view, setView] = useState<"current" | "archived">("current");
  const [adding, setAdding] = useState(false);

  if (!result) return <PageSkeleton />;

  const header = <ScreenHeader title="Contacts" back="/tabs" right={result.status === "ready" ? <><ArchiveButton tab="contacts" /><ExportButton tab="contacts" /></> : undefined} />;
  if (result.status !== "ready") {
    return (
      <main className="screen">
        {header}
        {result.status === "failed" ? <LoadFailed message="Couldn’t load Contacts." onRetry={reload} /> : <p className="muted">Contacts aren’t available yet.</p>}
      </main>
    );
  }

  const items = result.data;
  const archivedCount = items.filter((i) => i.contact.archived).length;
  const shown = filterContacts(items, query, archivedCount ? view : "current");
  const today = logicalToday();
  const addButton = (
    <button type="button" className="btn btn-primary btn-sm" onClick={() => setAdding(true)}>
      <IconPlus size={14} /> Add contact
    </button>
  );

  return (
    <main className="screen">
      {header}
      <ArchivedBar tab="contacts" />
      {stale && <LoadFailed message="Couldn’t refresh Contacts; showing what was loaded." onRetry={reload} />}

      {items.length === 0 ? (
        <>
          <p className={s.note}>No contacts yet. Add someone you’ve met or want to remember.</p>
          <div className={s.toolbar}>{addButton}</div>
        </>
      ) : (
        <>
          <div className={s.toolbar}>
            <input
              className={`input ${s.search}`} type="search" placeholder="Search contacts" aria-label="Search contacts"
              value={query} onChange={(e) => setQuery(e.target.value)}
            />
            {addButton}
          </div>
          {archivedCount > 0 && (
            <Segmented
              options={[{ value: "current", label: "Current" }, { value: "archived", label: `Archived (${archivedCount})` }]}
              value={view} onChange={setView}
            />
          )}
          {shown.length > 0 ? (
            <div className="card list">
              {shown.map((i) => <ContactRow key={i.contact.id} item={i} today={today} />)}
            </div>
          ) : (
            <p className={s.note}>
              {query.trim() ? "No contacts match that search." : view === "archived" ? "No archived contacts." : "Every contact is archived."}
            </p>
          )}
        </>
      )}

      {adding && (
        <ContactSheet
          others={items.map((i) => i.contact)}
          onClose={() => setAdding(false)}
          onSaved={(id) => (setAdding(false), id ? router.push(`/tabs/contacts/${id}`) : void reload())}
          onUse={(id) => (setAdding(false), router.push(`/tabs/contacts/${id}`))}
        />
      )}
    </main>
  );
}
