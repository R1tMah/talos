import Link from "next/link";
import { IconChevron } from "@/components/Icons";
import type { ContactListItem } from "@/lib/contacts/Contact";
import { contactSubtitle } from "@/lib/contacts/contactSubtitle";
import { followUpDue } from "@/lib/contacts/followUpDue";
import { lastContactText } from "@/lib/contacts/lastContactText";
import s from "./contacts.module.css";

/** One line of the Contacts list. Notes stay on the contact's page: never shown here. */
export function ContactRow({ item, today }: { item: ContactListItem; today: string }) {
  const { contact, lastContactOn, followUp } = item;
  const sub = contactSubtitle(contact);
  return (
    <Link href={`/tabs/contacts/${contact.id}`} className={s.row}>
      <span className={s.rowText}>
        <span className={s.name}>{contact.name}</span>
        {sub && <span className={s.meta}>{sub}</span>}
        <span className={s.meta}>{lastContactText(lastContactOn)}</span>
        {followUp && <span className={s.followUp}>Follow up: {followUp.body} · {followUpDue(followUp.due, today)}</span>}
      </span>
      <IconChevron size={16} className={s.chev} />
    </Link>
  );
}
