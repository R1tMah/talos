import { fmtDay } from "@/lib/date";

/** "Personal journal, Dec 27": a journal entry's receipt, and all Chat keeps of it. */
export const journalReceiptLabel = (destination: string, date: string) => `${destination}, ${fmtDay(date)}`;
