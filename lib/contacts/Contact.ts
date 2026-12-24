// Contacts (20261224220000_contacts). Rules: docs/recruiting/contacts-contract.md.

export type ContactKind = "recruiter" | "referral" | "alumni" | "hiring_manager" | "other";
export type InteractionKind = "message_sent" | "message_received" | "call" | "meeting" | "coffee_chat" | "other";

/** A person the user added by hand. Text fields are the user's own, as saved. */
export interface Contact {
  id: string;
  name: string;
  organization: string | null;
  role: string | null;
  kind: ContactKind | null;
  email: string | null;
  phone: string | null;
  link: string | null;
  /** Private, verbatim. */
  notes: string | null;
  /** The follow-up reminder last set, open or not: read `followUp` for the next planned action. */
  reminderId: string | null;
  archived: boolean;
  created: string;
  updated: string;
}

/** A dated conversation or outreach. `opportunityId` is as stored: resolve it before matching jobs. */
export interface ContactInteraction {
  id: string;
  contactId: string;
  occurredOn: string;
  kind: InteractionKind;
  summary: string | null;
  opportunityId: string | null;
  created: string;
}

/** The contact's next planned follow-up: its reminder, only while open. */
export interface ContactFollowUp {
  id: string;
  body: string;
  due: string | null;
  /** Long-term reminders keep their "show from" day when edited. */
  surface: string | null;
}

/** One contact ↔ one opportunity. `opportunityId` is as stored. */
export interface ContactLink {
  id: string;
  contactId: string;
  opportunityId: string;
  relationship: string | null;
  created: string;
}

/** A row of the Contacts list. */
export interface ContactListItem {
  contact: Contact;
  /** The latest live interaction's date, or null: derived, never stored. */
  lastContactOn: string | null;
  followUp: ContactFollowUp | null;
}

/** A job a contact is linked to, as opportunities_v1 has it now. */
export interface LinkedOpportunity {
  linkId: string;
  relationship: string | null;
  /** Resolved: the opportunity's current ID. */
  opportunityId: string;
  organization: string;
  role: string;
  stage: string | null;
  applicationId: string | null;
  toApplyId: string | null;
}

/** A contact's page. */
export interface ContactDetail extends ContactListItem {
  /** Live, newest first. */
  interactions: ContactInteraction[];
  /** Jobs still live, oldest link first. Links to removed jobs are left out. */
  opportunities: LinkedOpportunity[];
}

/** A contact on a job's page. Archived contacts are included (flagged on `contact`). */
export interface OpportunityContact extends ContactListItem {
  linkId: string;
  relationship: string | null;
}
