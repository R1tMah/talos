"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useRef, useState, type ReactNode } from "react";
import { ConfirmSheet } from "@/components/ConfirmSheet";
import { Disclosure } from "@/components/Disclosure";
import { IconIdCard, IconNote } from "@/components/Icons";
import { LoadFailed } from "@/components/LoadFailed";
import { PageSkeleton } from "@/components/Skeleton";
import { ScreenHeader } from "@/components/ui";
import { CONTACT_KINDS } from "@/lib/contacts/CONTACT_KINDS";
import { contactLinkHref } from "@/lib/contacts/contactLinkHref";
import { contactsApi } from "@/lib/contacts/contactsApi";
import { contactWriteProblem } from "@/lib/contacts/contactWriteProblem";
import { contactDetailsSummary } from "@/lib/contactFolds/contactDetailsSummary";
import { firstLine } from "@/lib/jobFolds/firstLine";
import type { ContactWrite } from "@/lib/contacts/parseContactWrite";
import { lastContactText } from "@/lib/contacts/lastContactText";
import { loadContact } from "@/lib/contacts/loadContact";
import { useContactLoad } from "@/lib/contacts/useContactLoad";
import { ContactSheet } from "./ContactSheet";
import { FollowUpSection } from "./FollowUpSection";
import { InteractionsSection } from "./InteractionsSection";
import { LinkedJobsSection } from "./LinkedJobsSection";
import { useFitHeading } from "@/lib/useFitHeading";
import s from "./contacts.module.css";

/**
 * One contact (/tabs/contacts/[id]): details and private notes, the follow-up, conversations and
 * linked jobs. Every change shows Undo.
 */
export function ContactPage({ id }: { id: string }) {
  const router = useRouter();
  const load = useCallback(() => loadContact(id), [id]);
  const { result, stale, reload } = useContactLoad(load);
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState<"archive" | "remove" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useFitHeading(heading, "var(--t-xl)", result?.status === "ready" ? result.data.contact.name : undefined);

  if (!result) return <PageSkeleton />;
  const header = (title?: string) => <ScreenHeader title={title} back="/tabs/contacts" />;
  if (result.status !== "ready") {
    return (
      <main className="screen">
        {header("Contact")}
        {result.status === "failed" ? (
          <LoadFailed message="Couldn’t load this contact." onRetry={reload} />
        ) : result.status === "not_found" ? (
          <p className="muted">This contact was removed, or isn’t yours. <Link href="/tabs/contacts" className={s.link}>All contacts</Link></p>
        ) : (
          <p className="muted">Contacts aren’t available yet.</p>
        )}
      </main>
    );
  }

  const { contact: c, followUp, interactions, opportunities, lastContactOn } = result.data;
  const kind = CONTACT_KINDS.find((k) => k.key === c.kind)?.label;
  const href = c.link ? contactLinkHref(c.link) : null;
  const details = ([
    ["Role", c.role], ["Organization", c.organization], ["Email", c.email], ["Phone", c.phone],
    ["Link", c.link && (href ? <a href={href} target="_blank" rel="noopener noreferrer" className={s.link}>{c.link}</a> : c.link)],
  ] as [string, ReactNode][]).filter((d) => !!d[1]);

  const write = async (w: Promise<ContactWrite>) => {
    setError(null);
    const r = await w;
    if (r.status !== "saved") setError(contactWriteProblem(r));
    return r.status === "saved";
  };

  return (
    <main className="screen">
      {header()}
      {stale && <LoadFailed message="Couldn’t refresh this contact; showing what was loaded." onRetry={reload} />}

      <div className={s.titleRow}>
        <h1 ref={heading} className={s.title}>{c.name}</h1>
        {kind && <span className="tag">{kind}</span>}
        {c.archived && <span className="tag tag-outline">Archived</span>}
      </div>
      <p className={s.note}>{lastContactText(lastContactOn)}</p>

      <div className={s.toolbar}>
        <button type="button" className="btn btn-sm" onClick={() => setEditing(true)}>Edit</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => (c.archived ? void write(contactsApi.archive(c.id, false)) : setConfirm("archive"))}>
          {c.archived ? "Unarchive" : "Archive"}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" style={{ color: "var(--danger)" }} onClick={() => setConfirm("remove")}>Remove</button>
      </div>
      {c.archived && <p className={s.note}>Archived: off the Contacts list and job pickers. Everything below stays as it is.</p>}
      {error && <p className={s.error} role="alert">{error}</p>}

      <Disclosure icon={<IconIdCard size={18} />} title="Details" label="Details" summary={contactDetailsSummary(c)}>
        {details.length > 0 && (
          <dl className={s.details}>
            {details.map(([k, v]) => <div key={k} style={{ display: "contents" }}><dt>{k}</dt><dd>{v}</dd></div>)}
          </dl>
        )}
        <div className={s.foldActions}>
          <button type="button" className="btn btn-sm" onClick={() => setEditing(true)}>Edit</button>
          {!details.length && <span className={s.note}>Add an organization, role or a way to reach them</span>}
        </div>
      </Disclosure>
      <Disclosure icon={<IconNote size={18} />} title="Notes" label="Notes" summary={c.notes ? firstLine(c.notes) : "None"}>
        {c.notes && <p className={s.notes}>{c.notes}</p>}
        <div className={s.foldActions}>
          <button type="button" className="btn btn-sm" onClick={() => setEditing(true)}>{c.notes ? "Edit" : "Add"}</button>
          {!c.notes && <span className={s.note}>Private and optional</span>}
        </div>
      </Disclosure>
      <FollowUpSection contactId={c.id} followUp={followUp} jobs={opportunities} />
      <InteractionsSection contactId={c.id} interactions={interactions} jobs={opportunities} />
      <LinkedJobsSection contactId={c.id} jobs={opportunities} />

      {editing && <ContactSheet contact={c} onClose={() => setEditing(false)} onSaved={() => setEditing(false)} />}
      {confirm === "archive" && (
        <ConfirmSheet title="Archive contact" confirmLabel="Archive" onClose={() => setConfirm(null)} onConfirm={() => void write(contactsApi.archive(c.id))}>
          Archive {c.name}? They leave the Contacts list and job pickers. Their notes, conversations and job links stay
          {followUp ? ", and their follow-up stays on Reminders" : ""}. You can unarchive them any time.
        </ConfirmSheet>
      )}
      {confirm === "remove" && (
        <ConfirmSheet
          title="Remove contact" confirmLabel="Remove" onClose={() => setConfirm(null)}
          onConfirm={async () => {
            if (await write(contactsApi.remove(c.id))) router.push("/tabs/contacts");
          }}
        >
          Remove {c.name}, with their notes, conversations and job links?{followUp ? " Their open follow-up is dismissed from Reminders too." : ""} Undo
          brings {followUp ? "both" : "them"} back. The jobs themselves aren’t changed.
        </ConfirmSheet>
      )}
    </main>
  );
}
