"use client";

import Link from "next/link";
import { IconCheck } from "@/components/Icons";
import type { ChecklistFacts } from "@/lib/onboarding/ChecklistFacts";
import { checklistDone } from "@/lib/onboarding/checklistDone";
import { checklistText } from "@/lib/onboarding/checklistText";
import type { ChecklistItem } from "@/lib/onboarding/types";

/**
 * The checklist's items, each ticked once done. `links` is off on the device that can't do them.
 */
export function ChecklistRows({ items, facts, links = true }: {
  items: readonly ChecklistItem[];
  facts: ChecklistFacts | null;
  links?: boolean;
}) {
  return (
    <ul className="ob-checklist">
      {items.map((item) => {
        const done = !!facts && checklistDone(item, facts);
        const t = checklistText[item];
        return (
          <li key={item} data-done={done ? "" : undefined}>
            <span className="ob-tick" aria-label={done ? "Done" : "To do"}>
              {done && <IconCheck />}
            </span>
            <span className="ob-checklist-text">
              {links && t.href && !done ? <Link href={t.href}>{t.label}</Link> : <b>{t.label}</b>}
              {!done && <span className="ob-note">{t.hint}</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
