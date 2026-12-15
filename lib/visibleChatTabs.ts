import type { Feature } from "./features/Feature";
import { OWNER_ONLY_TABS } from "./ownerOnlyTabs";
import { CHAT_TABS, type TabKey } from "./tabs";

// Built-in Work & Content stay owner-only in the UI/chips; new users use Personal + custom journals.
const OWNER_ONLY_CHAT_JOURNALS: ReadonlySet<string> = new Set(["content", "journal"]);
const PLAID_CHAT_TABS: ReadonlySet<string> = new Set(["spending", "subscriptions"]);

/**
 * The tab chips Chat offers this user: only tabs they actually have right now. Waits for
 * `archived` so unpicked/archived tabs never flash before settings load.
 */
export function visibleChatTabs(opts: {
  archived: ReadonlySet<string> | null;
  features: ReadonlySet<Feature> | null;
  owner: boolean | null;
}) {
  const { archived, features, owner } = opts;
  if (archived === null) return [];
  const hasPlaid = owner === true && Boolean(features?.has("plaid"));
  return CHAT_TABS.filter((t) => {
    if (archived.has(t.key)) return false;
    if (OWNER_ONLY_CHAT_JOURNALS.has(t.key)) return owner === true;
    if (PLAID_CHAT_TABS.has(t.key)) return hasPlaid;
    return owner === true || !OWNER_ONLY_TABS.includes(t.key as TabKey);
  });
}
