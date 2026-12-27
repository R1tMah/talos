"use client";

import { useId } from "react";
import { NameField } from "./NameField";
import { CARD_NAME_LIMITS } from "@/lib/CARD_NAME_LIMITS";

/**
 * The name field for what a card says after its big number. A unit typed here is used as typed for
 * every number, so where the built-in one changes with the count (1 interview, 5 interviews) the
 * hint says so.
 */
export function UnitNameField({ value, builtIn, onChange }: {
  value: string;
  builtIn: { unit: string; counted: boolean };
  onChange: (name: string) => void;
}) {
  const field = useId();
  const hint = useId();
  return (
    <div className="field">
      <label className="label" htmlFor={field}>Unit</label>
      <NameField id={field} value={value} placeholder={builtIn.unit} maxLength={CARD_NAME_LIMITS.unit} describedBy={builtIn.counted ? hint : undefined}
        onChange={onChange} />
      {builtIn.counted && (
        <span id={hint} className="faint" style={{ fontSize: "var(--t-xs)" }}>
          Shown as typed after any number: it won&rsquo;t switch between one and many the way &ldquo;{builtIn.unit}&rdquo; does.
        </span>
      )}
    </div>
  );
}
