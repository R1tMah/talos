"use client";

import Link from "next/link";
import { Sheet } from "./FormSheet";
import { chatTabHref } from "@/lib/chatTabHref";
import type { ChatTab } from "@/lib/tabs";

/**
 * Quick log's + sheet, for a user whose AI is off: every tab they can log to, each opening the
 * screen with its own add form. `tabs` is already filtered (archived, Finances off).
 */
export function QuickLogSheet({ tabs, onClose }: { tabs: readonly { key: ChatTab; label: string }[]; onClose: () => void }) {
  return (
    <Sheet title="Log by hand" onClose={onClose}>
      <div className="card list">
        {tabs.map((t) => (
          <Link key={t.key} href={chatTabHref(t.key)} className="row" onClick={onClose}>
            <span className="row-label">{t.label}</span>
          </Link>
        ))}
      </div>
    </Sheet>
  );
}
