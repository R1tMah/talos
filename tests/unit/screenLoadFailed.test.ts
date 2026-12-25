// A failed read on Spending, Subscriptions, Seasons, Long-Term Reminders, Experiences and a notepad
// says what failed, with Retry, not a bare "Failed." (9I-04's follow-up). Rendered to markup: the
// data hooks are mocked to a failed read, no browser.

import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

const failedRead = { rows: null, failed: true, reload: () => {} };
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }), usePathname: () => "/tabs", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/lib/spendingData", () => ({ useSpending: () => failedRead, spendingApi: {} }));
vi.mock("@/lib/subscriptionsData", () => ({ useSubscriptions: () => failedRead, subscriptionsApi: {} }));
vi.mock("@/lib/seasonsData", () => ({ useSeasons: () => failedRead, seasonsApi: {} }));
vi.mock("@/lib/useSeasonJournalPicks", () => ({ useSeasonJournalPicks: () => ({ picks: null, failed: false, reload: () => {}, savePick: () => {} }) }));
vi.mock("@/lib/journalsData", () => ({ useJournals: () => ({ rows: [], failed: false }) }));
vi.mock("@/lib/useIsOwner", () => ({ useIsOwner: () => false }));
vi.mock("@/lib/generalReminders", () => ({ useLongTermReminders: () => failedRead, generalRemindersApi: {} }));
vi.mock("@/lib/experiencesData", () => ({ useExperiences: () => failedRead, experiencesApi: {} }));
vi.mock("@/lib/notesData", () => ({ useNotes: () => failedRead, notesApi: {} }));
vi.mock("@/lib/useOwnerList", () => ({ useOwnerList: () => ({ list: [], loaded: true }) }));
vi.mock("@/lib/useSpendingWindow", () => ({ useSpendingWindow: () => ({ window: { since: "2026-12-01", days: 30 } }) }));

const { SpendingView } = await import("@/components/Spending");
const { SubscriptionsView } = await import("@/components/Subscriptions");
const { LongTermScreen } = await import("@/components/LongTerm");
const { LongTermRemindersScreen } = await import("@/components/LongTermReminders");
const { ExperiencesScreen } = await import("@/components/ExperiencesScreen");
const { NotepadScreen } = await import("@/components/Notepad");

it.each<[string, ReactElement, string]>([
  ["Spending", createElement(SpendingView), "Couldn’t load Spending."],
  ["Subscriptions", createElement(SubscriptionsView), "Couldn’t load Subscriptions."],
  ["Seasons", createElement(LongTermScreen), "Couldn’t load Seasons."],
  ["Long-Term Reminders", createElement(LongTermRemindersScreen), "Couldn’t load Long-Term Reminders."],
  ["Recommendations", createElement(ExperiencesScreen, { view: "recs" }), "Couldn’t load Recommendations."],
  ["a notepad", createElement(NotepadScreen, { kind: "content", title: "Content", exportDef: undefined } as never), "Couldn’t load Content."],
])("%s says what failed, with Retry", (_, el, words) => {
  const out = renderToStaticMarkup(el);
  expect(out).toContain('role="alert"');
  expect(out).toContain(words);
  expect(out).toMatch(/<button[^>]*>Retry<\/button>/);
  expect(out).not.toMatch(/>Failed\./);
});
