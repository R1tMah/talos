// What /api/chat and /api/confirm return. Every card is built by code from stored
// rows or checked values; the model never writes any of this text.
//
// Writes that wait on the owner point at a server-side proposal by id, so the
// client can choose one but can't change what it says.

import type { EodEntry, EodNote, EodQa, EodReminder, EodSpend } from "@/lib/eod";
import type { Change } from "@/lib/types";
import type { ChatTab } from "@/lib/tabs";
import type { JournalReceipt } from "./JournalReceipt";
import type { SavedView } from "./SavedView";

export interface CardOption {
  tool: string; // display name, e.g. "Saved meal"
  fields: [string, string][];
  proposalId: string;
  tab?: string; // the tab it would save to
}

export interface MissingField {
  name: string;
  label: string;
  type?: "number" | "text" | "date" | "time" | "select"; // default number
  options?: string[]; // for select
  optional?: boolean; // asked, but may be left blank
}

/**
 * Where a question card's answer stands on the client (11C, lib/chat/settleSave.ts). Kept with the
 * transcript, so a reload mid-save resumes the same request. `saving` is that request: a proposal
 * (sent again, it replays the first result) or a journal pick. `error` is why the last try didn't
 * save, shown on the still-open card.
 */
export interface SaveState {
  saving?: { proposalId: string; values?: Record<string, unknown> } | { journal: string };
  error?: string;
}

export type ChatCard =
  // `journal`: a journal entry's receipt; the card then reads "Saved to <label>".
  // `view`: how it reads (lib/agent/SavedView.ts); `tab`: the tracker it went to. Both optional:
  // older Chat history has neither, and shows `label`.
  | {
      kind: "saved"; label: string; actionId: string | null; googleEvent?: { calendarId: string; eventId: string }; undone?: boolean; journal?: JournalReceipt;
      view?: SavedView; tab?: string;
    }
  // "Which journal?": the message named no journal this account has. Nothing is written, and the
  // server keeps no copy of the words: Save sends the message again with the destination picked.
  | { kind: "journal_pick"; receipt: JournalReceipt; options: { key: string; label: string }[]; attempt?: number; resolved?: "saved" | "cancelled" } & SaveState
  // `suggested`: the tab the owner chose for a message like this before (lib/agent/learned.ts).
  | { kind: "unsure"; options: CardOption[]; title?: string; suggested?: string; resolved?: "picked" } & SaveState
  // Also used for "ask first" confirmations (a calendar event): then `title` and `action` replace the warning wording.
  | { kind: "warning"; detail: string; proposalId: string; text: string; title?: string; action?: string; resolved?: "saved" | "edit" } & SaveState
  | { kind: "confirm"; title: string; changes: Change[]; proposalId: string; resolved?: "confirmed" | "cancelled" } & SaveState
  | {
      kind: "estimate";
      name: string;
      date: string;
      caloriesLow: number;
      caloriesHigh: number;
      proteinLow: number;
      proteinHigh: number;
      price?: number | null;
      proposalId: string;
      resolved?: "confirmed" | "cancelled" | "filled";
    } & SaveState
  | { kind: "missing"; title: string; missing: MissingField[]; proposalId: string; resolved?: "filled" | "cancelled" } & SaveState
  // `message`: shown as is, in place of "Failed" (the spending cap's "limit reached").
  // `retry: false`: the failure of a tap on a question; Retry would resend the original message.
  | { kind: "failed"; detail?: string; message?: string; retry?: false }
  // End of day: what will be saved, waiting on Save EOD (lib/eod.ts, /api/eod).
  // `reminders`: open ones due today or overdue, to tick off on the card.
  | {
      kind: "eod"; date: string; notes: EodNote[]; spending: EodSpend[]; answers?: EodQa[]; reminders?: EodReminder[]; unclear?: string[];
      /** Other tabs' entries (a weigh-in, a run), saved through each tab's tool after the rest. */
      entries?: EodEntry[];
      proposalId: string; resolved?: "saved" | "cancelled";
    } & SaveState
  // An EOD interview question. Asked by the chat page itself, never by the server.
  | { kind: "ask"; text: string; step: number; of: number; resolved?: "answered" | "skipped" | "cancelled" }
  // AI off (Quick log): the rules couldn't settle the message, so nothing was saved. Points to the
  // + form, on `tab` when the message or chip named one.
  | { kind: "quick_log"; tab?: ChatTab }
  // After food is logged: that day's totals against its targets, read from the database (no model).
  | { kind: "left"; date: string; cal: number; calTarget: number; protein: number; proteinTarget: number }
  // Zero-LLM status read: today's totals or 7-day overview from the database.
  | {
      kind: "today_status";
      date: string;
      nutrition?: { calories: number; protein: number; entries: number; estimates: number } | null;
      targets?: { calories: number; protein: number } | null;
      weight?: { lb: number; date: string } | null;
      spending?: { category: string; total: number; entries: number } | null;
    }
  | {
      kind: "week_status";
      from: string;
      to: string;
      days: number;
      weight?: { avgLb: number; entries: number } | null;
      nutrition?: { daysLogged: number; avgCalories: number; avgProtein: number; calTarget?: number; proteinTarget?: number } | null;
      gym?: { workouts: number; daysTrained: number } | null;
      recruiting?: { applications?: number; callbacks?: number; href: string } | null;
      leetcode?: { attempts: number; problems: number } | null;
      spending?: { total: number; entries: number } | null;
    };

export interface ChatResponse {
  cards: ChatCard[];
}

export interface ConfirmRequest {
  proposalId: string;
  /** Values for a missing-fields card, keyed by MissingField.name. */
  values?: Record<string, number | string>;
}

/**
 * `replayed`: the proposal was already committed, and these are that commit's cards.
 * `status: "working"`: it's being committed right now (ask again). `retryable`: nothing was
 * written and the proposal is open again (a fill value was refused).
 */
export interface ConfirmResponse {
  cards: ChatCard[];
  replayed?: true;
  status?: "working";
  retryable?: true;
}
