"use client";

import { NameField } from "./NameField";
import { CARD_NAME_LIMITS } from "@/lib/CARD_NAME_LIMITS";
import type { CardPart } from "@/lib/CardPart";
import type { CardName } from "@/lib/cardNames";
import { JOURNAL_ROWS } from "@/lib/journalRows";

/** A custom journal card's lines, the ones it always shows, each with a name field (its card has no picks). */
export function JournalLineNames({ name, label, onRename }: {
  name: CardName | undefined;
  label: (key: string) => string | undefined;
  onRename: (part: CardPart, name: string) => void;
}) {
  return (
    <div className="field">
      <span className="label">Lines</span>
      {JOURNAL_ROWS.filter((r) => r.on).map((r) => {
        const placeholder = label(r.key) ?? r.label;
        return (
          <NameField key={r.key} value={name?.rows?.[r.key] ?? ""} placeholder={placeholder} maxLength={CARD_NAME_LIMITS.row}
            label={`What ${placeholder} says on the card`} onChange={(text) => onRename(r.key, text)} />
        );
      })}
    </div>
  );
}
