/**
 * Tables Download backup leaves out, each with why. The reasons go into the backup file
 * itself, so whoever reads it knows what isn't there.
 */
export const BACKUP_EXCLUDED: Record<string, string> = {
  actions: "The Undo log: a before/after copy of every write. It repeats the tables' history and is by far the largest table.",
  extension_capture_actions: "Links Undo log rows to each Chrome extension capture; meaningless without the Undo log.",
  message_log: "Chat log: what was typed to the chat and what came back, not data the tabs keep.",
  message_followups: "Chat log: the cards a chat message's follow-up taps returned.",
  pending_proposals: "Chat's unconfirmed proposals: each expires after a day or once it's used.",
  pending_inbox_updates: "Inbox scan's unanswered proposals: a short-lived queue; answering one writes the real change.",
  inbox_messages: "Inbox scan's memory of which Gmail messages it has already classified, so none is classified twice.",
  watch_items: "Fetched from outside sources by the Watch refresh job, not written by the owner.",
  lc_catalog: "Reference data: the catalog of LeetCode problems, the same for everyone.",
  extension_tokens: "Secrets: only a hash of each extension token is kept, and the owner's session can't read it by design.",
  google_auth: "Secrets: Google OAuth tokens. The owner's session has no access to this table by design.",
  plaid_items: "Secrets: Plaid access tokens. The owner's session has no access to this table by design.",
  push_subscriptions: "Device addresses and keys for push notifications: they only work in the browser that made them, so a copy restores nothing.",
  push_log: "Server bookkeeping for push notifications: when each one was sent, so repeats wait their interval.",
  app_errors: "Error log for the owner (Settings > Errors): every user's crashes, kept 30 days. Not anyone's entries.",
  future_letter_ids: "Server bookkeeping for letter pictures. The owner's session has no access to this table by design.",
  account_deletions: "The owner's log of deleted accounts (an id, when, and counts); it describes users who no longer exist, not entries.",
  onboarding: "Where this account is in first-time setup, and the hour of the nothing-logged nudge (set again in Settings > Notifications).",
  onboarding_events: "What people did during first-time setup, for the owner to look at; nobody else can read them.",
  invites: "The owner's list of who may sign up: account administration, not entries.",
  user_features: "Which features are switched on for this account (Google, Plaid, Portfolio, custom tools): account settings, set in Settings, not entries.",
  account_access: "Whether the owner has paused this account or revoked its connector tokens: set by the owner, not entries.",
  api_caps: "This account's Claude spending caps: set by the owner in Settings > People, not entries.",
};
