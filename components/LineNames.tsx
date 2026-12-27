"use client";

import { NameField } from "./NameField";
import { CARD_NAME_LIMITS } from "@/lib/CARD_NAME_LIMITS";
import type { CardPart } from "@/lib/CardPart";
import type { CardName } from "@/lib/cardNames";

/** A name field for each of a card's lines, for a card with no stat picks to put them beside. */
export function LineNames({ keys, name, label, onRename }: {
  keys: string[];
  name: CardName | undefined;
  label: (key: string) => string | undefined;
  onRename: (part: CardPart, name: string) => void;
}) {
  if (!keys.length) return null;
  return (
    <div className="field">
      <span className="label">Lines</span>
      {keys.map((key) => {
        const placeholder = label(key) ?? key;
        return (
          <NameField key={key} value={name?.rows?.[key] ?? ""} placeholder={placeholder} maxLength={CARD_NAME_LIMITS.row}
            label={`What ${placeholder} says on the card`} onChange={(text) => onRename(key, text)} />
        );
      })}
    </div>
  );
}
