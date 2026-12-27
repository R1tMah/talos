"use client";

import { useState } from "react";

/**
 * A text field for a name whose empty value means "the built-in one", shown as the placeholder.
 * Each change goes out trimmed while the field keeps what's typed, so a space between two words
 * survives; a change from outside (Back to defaults) replaces what's typed.
 */
export function NameField({ id, value, placeholder, maxLength, label, describedBy, onChange, disabled, className = "input" }: {
  id?: string;
  value: string;
  placeholder: string;
  maxLength: number;
  /** Its accessible name, when no visible label is tied to it. */
  label?: string;
  /** The id of a hint that says more about it. */
  describedBy?: string;
  onChange: (name: string) => void;
  disabled?: boolean;
  className?: string;
}) {
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    if (value !== text.trim()) setText(value);
  }
  return (
    <input id={id} type="text" className={className} value={text} placeholder={placeholder} maxLength={maxLength}
      aria-label={label} aria-describedby={describedBy} disabled={disabled} autoComplete="off" enterKeyHint="done"
      onChange={(e) => {
        setText(e.target.value);
        onChange(e.target.value.trim());
      }} />
  );
}
