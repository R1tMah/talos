"use client";

import Link from "next/link";
import { IconCheck } from "@/components/Icons";
import type { ChecklistFacts } from "@/lib/onboarding/ChecklistFacts";
import { checklistDone } from "@/lib/onboarding/checklistDone";
import { checklistText } from "@/lib/onboarding/checklistText";
import type { ChecklistItem } from "@/lib/onboarding/types";

/**
 * The checklist's items, each ticked once done. The connector is only seen done once it has
 * written something, so it also gets a "Mark done" for someone who connected and only read.
 * `onTick` is absent where ticking by hand isn't offered.
 */
export function ChecklistRows({ items, facts, onTick, links = true }: {
  items: readonly ChecklistItem[];
  facts: ChecklistFacts | null;
  onTick?: (item: ChecklistItem) => void;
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
            {!done && facts && onTick && item === "connector" && (
              <button type="button" className="btn btn-sm" onClick={() => onTick(item)}>
                Mark done
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
