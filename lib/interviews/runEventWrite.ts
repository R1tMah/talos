"use client";

import type { LoggedWrite } from "../recruiting/parseLoggedWrite";
import { announceLoggedWrite } from "../recruiting/announceLoggedWrite";
import { dataChanged } from "../undo";
import { loggedWriteProblem } from "../recruiting/loggedWriteProblem";

/**
 * Runs one event write from a sheet: on success the "Saved: … · Undo" toast and a reload of
 * every screen showing events; otherwise the sentence to show in the sheet.
 */
export async function runEventWrite(text: string, write: Promise<LoggedWrite>): Promise<string | null> {
  const res = await write;
  if (res.status !== "saved") return loggedWriteProblem(res);
  announceLoggedWrite(text, res);
  dataChanged();
  return null;
}
