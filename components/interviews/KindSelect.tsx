"use client";

import { useState } from "react";

const OTHER = " other";

/**
 * The event kind: the defaults and the kinds the user has used (eventKindChoices), or one typed
 * by hand under "Something else…". Stored as written.
 */
export function KindSelect({ value, onChange, choices }: { value: string; onChange: (v: string) => void; choices: readonly string[] }) {
  const [typing, setTyping] = useState(() => !!value && !choices.includes(value));
  if (typing) {
    return (
      <span style={{ display: "flex", gap: "var(--s-2)" }}>
        <input
          className="input"
          style={{ flex: 1, minWidth: 0 }}
          aria-label="Kind"
          autoFocus
          maxLength={60}
          placeholder="e.g. Portfolio review"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => (setTyping(false), onChange(choices[0] ?? ""))}>
          List
        </button>
      </span>
    );
  }
  return (
    <select className="input" value={value} onChange={(e) => (e.target.value === OTHER ? (setTyping(true), onChange("")) : onChange(e.target.value))}>
      {choices.map((k) => (
        <option key={k}>{k}</option>
      ))}
      <option value={OTHER}>Something else…</option>
    </select>
  );
}
